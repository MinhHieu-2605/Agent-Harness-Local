use super::super::agent_stream::AgentStream;
use super::super::types::ConnectionConfig;
use super::*;
fn endpoint() -> ChatEndpoint {
    ChatEndpoint {
        connection: ConnectionConfig {
            protocol: "openai".into(),
            base_url: "http://127.0.0.1".into(),
            auth: "none".into(),
            api_key: String::new(),
        },
        model_id: "fixture".into(),
        model_name: "Fixture".into(),
        supports_thinking: true,
    }
}
#[test]
fn maps_native_history_and_strict_tools() {
    let turns = vec![
        ModelTurn {
            role: "system".into(),
            content: "rules".into(),
            discovered_tools: ["read_file", "copy_file"].map(String::from).into(),
            ..Default::default()
        },
        ModelTurn {
            role: "assistant".into(),
            tool_calls: vec![ToolCall {
                id: "call_1".into(),
                name: "read_file".into(),
                arguments: json!({"path":"a"}),
            }],
            ..Default::default()
        },
        ModelTurn {
            role: "tool".into(),
            content: "file bytes".into(),
            tool_call_id: Some("call_1".into()),
            tool_name: Some("read_file".into()),
            ..Default::default()
        },
    ];
    let oa = body(Protocol::OpenAi, &endpoint(), &turns, false).unwrap();
    assert!(oa.get("parallel_tool_calls").is_none());
    assert_eq!(
        oa["messages"][1]["tool_calls"][0]["function"]["arguments"],
        r#"{"path":"a"}"#
    );
    assert_eq!(oa["messages"][2]["tool_call_id"], "call_1");
    assert_eq!(oa["tools"].as_array().unwrap().len(), 2);
    let copy = oa["tools"].as_array().unwrap().iter()
        .find(|tool| tool["function"]["name"] == "copy_file").unwrap();
    assert_eq!(copy["function"]["parameters"]["required"], json!(["source", "destination"]));
    assert_eq!(copy["function"]["parameters"]["additionalProperties"], false);
    let read = &oa["tools"][0]["function"]["parameters"];
    assert_eq!(read["required"], json!(["path"]));
    for field in ["offset", "limit"] {
        assert_eq!(read["properties"][field], json!({"type":"integer","minimum":1}));
    }
    assert_eq!(
        oa["tools"][0]["function"]["parameters"]["additionalProperties"],
        false
    );
    let an = body(Protocol::Anthropic, &endpoint(), &turns, true).unwrap();
    assert_eq!(an["system"], "rules");
    assert_eq!(an["messages"][0]["content"][0]["type"], "tool_use");
    assert_eq!(an["messages"][1]["content"][0]["tool_use_id"], "call_1");
    assert_eq!(an["tool_choice"], json!({"type":"auto"}));
    let ol = body(Protocol::Ollama, &endpoint(), &turns, true).unwrap();
    assert_eq!(ol["messages"][2]["tool_name"], "read_file");
    assert_eq!(
        ol["messages"][1]["tool_calls"][0]["function"]["arguments"],
        json!({"path":"a"})
    );
}
#[test]
fn accepts_native_tool_only_replies_for_all_protocols() {
    let fixtures = [
        (
            Protocol::OpenAi,
            json!({"choices":[{"message":{"role":"assistant","content":null,"tool_calls":[{"id":"c","type":"function","function":{"name":"list_files","arguments":"{\"path\":\".\"}"}}]},"finish_reason":"tool_calls"}]}),
        ),
        (
            Protocol::Ollama,
            json!({"done":true,"message":{"role":"assistant","tool_calls":[{"function":{"name":"list_files","arguments":{"path":"."}}}]}}),
        ),
        (
            Protocol::Anthropic,
            json!({"type":"message","role":"assistant","stop_reason":"tool_use","content":[{"type":"tool_use","id":"c","name":"list_files","input":{"path":"."}}]}),
        ),
    ];
    for (protocol, value) in fixtures {
        let result = reply(protocol, &value).unwrap();
        assert_eq!(result.calls.len(), 1);
        assert_eq!(result.calls[0].arguments, json!({"path":"."}));
        assert!(!result.calls[0].id.is_empty());
    }
}
#[test]
fn text_that_looks_like_a_tool_is_only_text() {
    let value = json!({"choices":[{"message":{"role":"assistant","content":"```json {tool: run_command}```"},"finish_reason":"stop"}]});
    let result = reply(Protocol::OpenAi, &value).unwrap();
    assert!(result.calls.is_empty());
    assert!(result.content.contains("run_command"));
}
#[test]
fn rejects_malformed_duplicate_and_oversized_calls() {
    for calls in [
        json!([{"id":"c","type":"function","function":{"name":"read_file","arguments":"{"}}]),
        json!([{"id":"c","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"a\",\"extra\":true}"}}]),
        json!([{"id":"c","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"a\"}"}},{"id":"c","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"b\"}"}}]),
        json!([{"id":"c","type":"function","function":{"name":"write_file","arguments":json!({"path":"a","content":"x".repeat(crate::config::AGENT_TOOL_CONTENT_BYTES+1)}).to_string()}}]),
    ] {
        assert!(reply(Protocol::OpenAi,&json!({"choices":[{"message":{"role":"assistant","tool_calls":calls},"finish_reason":"tool_calls"}]})).is_err());
    }
}
fn sse(value: Value) -> String {
    format!("data: {}\n\n", value)
}
#[test]
fn assembles_openai_fragments_and_emits_real_deltas() {
    let wire=[sse(json!({"choices":[{"index":0,"delta":{"content":"hé","reasoning_content":"thinking","tool_calls":[{"index":0,"id":"call_","type":"function","function":{"name":"read_","arguments":"{\"path\":"}}]}}]})),sse(json!({"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"1","function":{"name":"file","arguments":"\"a\"}"}}]},"finish_reason":"tool_calls"}]})),"data: [DONE]\n\n".into()].concat();
    for split in 1..wire.len() {
        let mut parser = AgentStream::new(Protocol::OpenAi);
        let mut chunks = Vec::new();
        parser
            .feed(&wire.as_bytes()[..split], &mut |c| chunks.push(c))
            .unwrap();
        parser
            .feed(&wire.as_bytes()[split..], &mut |c| chunks.push(c))
            .unwrap();
        let result = parser.finish(&mut |_| {}).unwrap();
        assert_eq!(result.calls[0].id, "call_1");
        assert_eq!(result.calls[0].name, "read_file");
        assert_eq!(result.content, "hé");
        assert_eq!(result.thinking.as_deref(), Some("thinking"));
        assert_eq!(
            chunks
                .iter()
                .map(|c| c.content.as_str())
                .collect::<String>(),
            "hé"
        );
    }
}
#[test]
fn assembles_anthropic_json_and_requires_block_stop() {
    let events = vec![
        json!({"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"c","name":"read_file","input":{}}}),
        json!({"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{\"path\":"}}),
        json!({"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"\"a\"}"}}),
        json!({"type":"content_block_stop","index":0}),
        json!({"type":"message_delta","delta":{"stop_reason":"tool_use"}}),
        json!({"type":"message_stop"}),
    ];
    let wire = events.into_iter().map(sse).collect::<String>();
    let mut parser = AgentStream::new(Protocol::Anthropic);
    for byte in wire.bytes() {
        parser.feed(&[byte], &mut |_| {}).unwrap();
    }
    assert_eq!(
        parser.finish(&mut |_| {}).unwrap().calls[0].arguments,
        json!({"path":"a"})
    );
    let mut parser = AgentStream::new(Protocol::Anthropic);
    parser.feed(sse(json!({"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"c","name":"read_file","input":{"path":"a"}}})).as_bytes(),&mut |_|{}).unwrap();
    parser
        .feed(sse(json!({"type":"message_stop"})).as_bytes(), &mut |_| {})
        .unwrap();
    assert!(parser.finish(&mut |_| {}).is_err());
}
#[test]
fn ollama_streams_tools_and_rejects_truncated_json() {
    let wire = format!(
        "{}\n{}\n",
        json!({"message":{"role":"assistant","thinking":"hmm","tool_calls":[{"function":{"name":"list_files","arguments":{"path":"."}}}]},"done":false}),
        json!({"message":{"role":"assistant","content":""},"done":true})
    );
    let mut parser = AgentStream::new(Protocol::Ollama);
    for byte in wire.bytes() {
        parser.feed(&[byte], &mut |_| {}).unwrap();
    }
    let result = parser.finish(&mut |_| {}).unwrap();
    assert_eq!(result.calls[0].name, "list_files");
    assert_eq!(result.thinking.as_deref(), Some("hmm"));
    let mut parser = AgentStream::new(Protocol::OpenAi);
    parser
        .feed(
            sse(json!({"choices":[{"delta":{"content":"partial"}}]})).as_bytes(),
            &mut |_| {},
        )
        .unwrap();
    assert_eq!(
        parser.finish(&mut |_| {}).unwrap_err().code,
        "stream_incomplete"
    );
}

#[test]
fn rejects_truncation_duplicate_ids_and_unknown_tools() {
    let valid_call = json!({"id":"same","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"a\"}"}});
    let fixtures = [
        json!({"choices":[{"message":{"role":"assistant","tool_calls":[valid_call.clone()]},"finish_reason":"length"}]}),
        json!({"choices":[{"message":{"role":"assistant","tool_calls":[valid_call.clone(),valid_call]},"finish_reason":"tool_calls"}]}),
        json!({"choices":[{"message":{"role":"assistant","tool_calls":[{"id":"c","type":"function","function":{"name":"host_shell","arguments":"{\"command\":\"id\"}"}}]},"finish_reason":"tool_calls"}]}),
        json!({"choices":[{"message":{"role":"assistant","tool_calls":[{"id":"c","type":"function","function":{"name":"run_command","arguments":"{\"command\":\"id\",\"shell\":\"host\"}"}}]},"finish_reason":"tool_calls"}]}),
    ];
    for fixture in fixtures {
        assert!(reply(Protocol::OpenAi, &fixture).is_err());
    }
    let mut parser = AgentStream::new(Protocol::OpenAi);
    let mut chunks = Vec::new();
    parser.feed(sse(json!({"choices":[{"index":0,"delta":{"content":"kept","tool_calls":[{"index":0,"id":"c","type":"function","function":{"name":"read_file","arguments":"{\"path\":"}}]}}]})).as_bytes(),&mut |c|chunks.push(c)).unwrap();
    parser
        .feed(
            sse(json!({"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}))
                .as_bytes(),
            &mut |_| {},
        )
        .unwrap();
    assert!(parser.finish(&mut |_| {}).is_err());
    assert_eq!(chunks[0].content, "kept");
}
#[test]
fn preserves_text_and_thinking_in_each_stream_format() {
    let fixtures=[
        (Protocol::OpenAi, [sse(json!({"choices":[{"index":0,"delta":{"reasoning_content":"thought","content":"answer"}}]})),sse(json!({"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}))].concat()),
        (Protocol::Ollama, format!("{}\n",json!({"message":{"role":"assistant","thinking":"thought","content":"answer"},"done":true}))),
        (Protocol::Anthropic, [sse(json!({"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":"thought","signature":"signed"}})),sse(json!({"type":"content_block_stop","index":0})),sse(json!({"type":"content_block_start","index":1,"content_block":{"type":"text","text":"an"}})),sse(json!({"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"swer"}})),sse(json!({"type":"content_block_stop","index":1})),sse(json!({"type":"message_stop"}))].concat())
    ];
    for (protocol, wire) in fixtures {
        let mut parser = AgentStream::new(protocol);
        let mut chunks = Vec::new();
        for byte in wire.bytes() {
            parser.feed(&[byte], &mut |c| chunks.push(c)).unwrap();
        }
        let result = parser.finish(&mut |_| {}).unwrap();
        assert_eq!(result.content, "answer");
        assert_eq!(result.thinking.as_deref(), Some("thought"));
        assert!(result.calls.is_empty());
        assert_eq!(
            chunks
                .iter()
                .map(|c| c.content.as_str())
                .collect::<String>(),
            "answer"
        );
        assert_eq!(
            chunks
                .iter()
                .map(|c| c.thinking.as_str())
                .collect::<String>(),
            "thought"
        );
    }
}
#[test]
fn rejects_unfinished_anthropic_tool_blocks_and_stream_error() {
    let mut parser = AgentStream::new(Protocol::Anthropic);
    parser.feed(sse(json!({"type":"content_block_delta","index":5,"delta":{"type":"input_json_delta","partial_json":"{}"}})).as_bytes(),&mut |_|{}).unwrap_err();
    let mut parser = AgentStream::new(Protocol::Anthropic);
    parser.feed(sse(json!({"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"c","name":"read_file","input":{}}})).as_bytes(),&mut |_|{}).unwrap();
    let error = parser
        .feed(
            sse(json!({"type":"message_delta","delta":{"stop_reason":"max_tokens"}})).as_bytes(),
            &mut |_| {},
        )
        .unwrap_err();
    assert_eq!(error.code, "invalid_response");
    let mut parser = AgentStream::new(Protocol::OpenAi);
    assert_eq!(
        parser
            .feed(
                sse(json!({"error":{"message":"private error"}})).as_bytes(),
                &mut |_| {}
            )
            .unwrap_err()
            .code,
        "stream_error"
    );
}
#[test]
fn caps_streamed_argument_assembly_and_frame_buffer() {
    let mut parser = AgentStream::new(Protocol::OpenAi);
    let fragment = "x".repeat(64 * 1024);
    for n in 0..crate::config::AGENT_TOOL_CONTENT_BYTES / fragment.len() {
        parser.feed(sse(json!({"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":if n==0 {Some("c")}else{None},"function":{"name":if n==0 {Some("write_file")}else{None},"arguments":fragment}}]}}]})).as_bytes(),&mut |_|{}).unwrap();
    }
    assert_eq!(parser.feed(sse(json!({"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"x"}}]}}]})).as_bytes(),&mut |_|{}).unwrap_err().code,"response_too_large");
    let mut parser = AgentStream::new(Protocol::Ollama);
    assert_eq!(
        parser
            .feed(
                &vec![b'x'; crate::config::MODEL_CHAT_STREAM_FRAME_BYTES + 1],
                &mut |_| {}
            )
            .unwrap_err()
            .code,
        "response_too_large"
    );
}
#[test]
fn rejects_duplicate_argument_properties_in_native_json() {
    let fixture = json!({"choices":[{"message":{"role":"assistant","tool_calls":[{"id":"c","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"a\",\"path\":\"b\"}"}}]},"finish_reason":"tool_calls"}]});
    assert!(reply(Protocol::OpenAi, &fixture).is_err());
}

fn continuation(reply: ModelToolReply) -> Vec<ModelTurn> {
    let call = reply.calls[0].clone();
    vec![
        ModelTurn {
            role: "assistant".into(),
            content: reply.content,
            thinking: reply.thinking,
            provider_blocks: reply.provider_blocks,
            tool_calls: reply.calls,
            ..Default::default()
        },
        ModelTurn {
            role: "tool".into(),
            content: "approved and executed".into(),
            tool_call_id: Some(call.id),
            tool_name: Some(call.name),
            ..Default::default()
        },
    ]
}
#[test]
fn replays_streamed_anthropic_signed_thinking_and_assembled_tool_blocks() {
    let events = vec![
        json!({"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":"","signature":""}}),
        json!({"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"inspect first"}}),
        json!({"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"signed_"}}),
        json!({"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"bytes"}}),
        json!({"type":"content_block_stop","index":0}),
        json!({"type":"content_block_start","index":1,"content_block":{"type":"redacted_thinking","data":"opaque encrypted payload"}}),
        json!({"type":"content_block_stop","index":1}),
        json!({"type":"content_block_start","index":2,"content_block":{"type":"text","text":"I will "}}),
        json!({"type":"content_block_delta","index":2,"delta":{"type":"text_delta","text":"read it"}}),
        json!({"type":"content_block_stop","index":2}),
        json!({"type":"content_block_start","index":3,"content_block":{"type":"tool_use","id":"c","name":"read_file","input":{}}}),
        json!({"type":"content_block_delta","index":3,"delta":{"type":"input_json_delta","partial_json":"{\"path\":"}}),
        json!({"type":"content_block_delta","index":3,"delta":{"type":"input_json_delta","partial_json":"\"a\"}"}}),
        json!({"type":"content_block_stop","index":3}),
        json!({"type":"message_delta","delta":{"stop_reason":"tool_use"}}),
        json!({"type":"message_stop"}),
    ];
    let wire = events.into_iter().map(sse).collect::<String>();
    let mut parser = AgentStream::new(Protocol::Anthropic);
    let mut chunks = Vec::new();
    for byte in wire.bytes() {
        parser.feed(&[byte], &mut |c| chunks.push(c)).unwrap();
    }
    let reply = parser.finish(&mut |_| {}).unwrap();
    assert_eq!(
        reply.provider_blocks,
        Some(json!([
            {"type":"thinking","thinking":"inspect first","signature":"signed_bytes"},
            {"type":"redacted_thinking","data":"opaque encrypted payload"},
            {"type":"text","text":"I will read it"},
            {"type":"tool_use","id":"c","name":"read_file","input":{"path":"a"}}
        ]))
    );
    let request = body(Protocol::Anthropic, &endpoint(), &continuation(reply), true).unwrap();
    assert_eq!(
        request["messages"][0]["content"][0]["signature"],
        "signed_bytes"
    );
    assert_eq!(
        request["messages"][0]["content"][1]["data"],
        "opaque encrypted payload"
    );
    assert_eq!(
        request["messages"][0]["content"][3]["input"],
        json!({"path":"a"})
    );
    assert_eq!(request["messages"][1]["content"][0]["tool_use_id"], "c");
    let displayed = chunks
        .iter()
        .map(|c| format!("{}{}", c.content, c.thinking))
        .collect::<String>();
    assert!(!displayed.contains("signed_") && !displayed.contains("encrypted"));
}
#[test]
fn preserves_exact_nonstreamed_anthropic_blocks_including_redacted_and_citations() {
    let blocks = json!([
        {"type":"redacted_thinking","data":"opaque"},
        {"type":"thinking","thinking":"reason","signature":"signed"},
        {"type":"text","text":"read","citations":[]},
        {"type":"tool_use","id":"c","name":"read_file","input":{"path":"a"}}
    ]);
    let response = reply(
        Protocol::Anthropic,
        &json!({"role":"assistant","type":"message","stop_reason":"tool_use","content":blocks}),
    )
    .unwrap();
    assert_eq!(response.provider_blocks, Some(blocks.clone()));
    let request = body(
        Protocol::Anthropic,
        &endpoint(),
        &continuation(response),
        true,
    )
    .unwrap();
    assert_eq!(request["messages"][0]["content"], blocks);
}
#[test]
fn maps_reasoning_history_back_to_openai_and_ollama() {
    for (protocol, field, value) in [
        (
            Protocol::OpenAi,
            "reasoning_content",
            json!({"choices":[{"message":{"role":"assistant","reasoning_content":"retain reasoning","tool_calls":[{"id":"c","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"a\"}"}}]},"finish_reason":"tool_calls"}]}),
        ),
        (
            Protocol::Ollama,
            "thinking",
            json!({"done":true,"message":{"role":"assistant","thinking":"retain reasoning","tool_calls":[{"function":{"name":"read_file","arguments":{"path":"a"}}}]}}),
        ),
    ] {
        let response = reply(protocol, &value).unwrap();
        let request = body(protocol, &endpoint(), &continuation(response), true).unwrap();
        assert_eq!(request["messages"][0][field], "retain reasoning");
        assert!(request["messages"][1].get(field).is_none());
    }
}

#[test]
fn rejects_tool_execution_with_unsigned_or_unclosed_thinking_history() {
    let blocks = json!([{ "type":"thinking","thinking":"reason","signature":"" },{"type":"tool_use","id":"c","name":"read_file","input":{"path":"a"}}]);
    assert!(reply(
        Protocol::Anthropic,
        &json!({"type":"message","role":"assistant","stop_reason":"tool_use","content":blocks})
    )
    .is_err());
    let wire=vec![
        json!({"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":"reason","signature":"signed"}}),
        json!({"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"c","name":"read_file","input":{"path":"a"}}}),
        json!({"type":"content_block_stop","index":1}),
        json!({"type":"message_stop"})
    ].into_iter().map(sse).collect::<String>();
    let mut parser = AgentStream::new(Protocol::Anthropic);
    parser.feed(wire.as_bytes(), &mut |_| {}).unwrap();
    assert!(parser.finish(&mut |_| {}).is_err());
}
#[test]
fn retains_signature_only_thinking_and_redacted_only_reasoning() {
    for reasoning in [
        json!({"type":"thinking","thinking":"","signature":"signed-only"}),
        json!({"type":"redacted_thinking","data":"encrypted-only"}),
    ] {
        let blocks =
            json!([reasoning,{"type":"tool_use","id":"c","name":"read_file","input":{"path":"a"}}]);
        let result = reply(
            Protocol::Anthropic,
            &json!({"type":"message","role":"assistant","stop_reason":"tool_use","content":blocks}),
        )
        .unwrap();
        let request = body(
            Protocol::Anthropic,
            &endpoint(),
            &continuation(result),
            true,
        )
        .unwrap();
        assert_eq!(request["messages"][0]["content"], blocks);
    }
}
#[test]
fn rejects_provider_history_that_does_not_match_the_validated_call_list() {
    let turn = ModelTurn {
        role: "assistant".into(),
        content: "text".into(),
        provider_blocks: Some(
            json!([{"type":"tool_use","id":"hidden","name":"read_file","input":{"path":"a"}}]),
        ),
        ..Default::default()
    };
    assert!(body(Protocol::Anthropic, &endpoint(), &[turn], true).is_err());
}

#[test]
fn ollama_defaults_only_an_empty_list_files_call_to_project_root() {
    let make = |name: &str, args: Value| {
        json!({
            "done":true,
            "message":{"role":"assistant","tool_calls":[{"function":{"name":name,"arguments":args}}]}
        })
    };
    assert_eq!(
        reply(Protocol::Ollama, &make("list_files", json!({})))
            .unwrap()
            .calls[0]
            .arguments,
        json!({"path":"."})
    );
    assert!(reply(Protocol::Ollama, &make("list_files", json!({"path":null}))).is_err());
    assert!(reply(Protocol::Ollama, &make("delete_file", json!({}))).is_err());
}

#[test]
fn ollama_does_not_release_truncated_calls_when_trying_to_recover_thinking() {
    let thought = json!({"done":true,"done_reason":"length","message":{"role":"assistant","thinking":"list first"}});
    assert_eq!(
        reply(Protocol::Ollama, &thought).unwrap_err().code,
        "thinking_only"
    );
    let mut parser = AgentStream::new(Protocol::Ollama);
    let truncated = json!({"done":true,"done_reason":"length","message":{"role":"assistant","thinking":"list first","tool_calls":[{"function":{"name":"list_files","arguments":{}}}]}});
    assert_eq!(
        parser
            .feed(format!("{truncated}\n").as_bytes(), &mut |_| {})
            .unwrap_err()
            .code,
        "incomplete_tool_batch"
    );
}

#[test]
fn gemini_flash_lite_requests_and_displays_thought_summaries() {
    let mut endpoint = endpoint();
    endpoint.connection.base_url =
        "https://generativelanguage.googleapis.com/v1beta/openai/".into();
    endpoint.model_id = "gemini-3.1-flash-lite".into();
    let on = body(Protocol::OpenAi, &endpoint, &[], true).unwrap();
    let off = body(Protocol::OpenAi, &endpoint, &[], false).unwrap();
    assert_eq!(on["extra_body"]["google"]["thinking_config"]["include_thoughts"], true);
    assert_eq!(on["extra_body"]["google"]["thinking_config"]["thinking_level"], "medium");
    assert!(on.get("reasoning_effort").is_none());
    assert_eq!(off["reasoning_effort"], "minimal");
    assert!(off.get("extra_body").is_none());

    let mut stream = AgentStream::new(Protocol::OpenAi);
    let summary = r#"data: {"choices":[{"delta":{"content":"Summary","extra_content":{"google":{"thought":true}}}}]}"#;
    let final_text = r#"data: {"choices":[{"delta":{"content":"Answer"},"finish_reason":"stop"}]}"#;
    let signature = r#"data: {"choices":[{"delta":{"extra_content":{"google":{"thought_signature":"opaque"}}}}]}"#;
    stream.feed(format!("{summary}\n\n{signature}\n\n{final_text}\n\ndata: [DONE]\n\n").as_bytes(), &mut |_| {}).unwrap();
    let result = stream.finish(&mut |_| {}).unwrap();
    assert_eq!(result.thinking.as_deref(), Some("Summary"));
    assert_eq!(result.content, "Answer");
}

#[test]
fn gemini_thought_without_text_or_tools_is_recoverable() {
    let thought = sse(json!({
        "choices": [{"delta": {"content": "I will create the folder.",
            "extra_content": {"google": {"thought": true}}}}]
    }));
    for reason in ["stop", "length", "content_filter"] {
        let end = sse(json!({"choices": [{"delta": {}, "finish_reason": reason}]}));
        let mut stream = AgentStream::new(Protocol::OpenAi);
        let error = stream
            .feed(format!("{thought}{end}").as_bytes(), &mut |_| {})
            .and_then(|_| stream.finish(&mut |_| {}))
            .unwrap_err();
        assert_eq!(
            error.code,
            if reason == "content_filter" { "invalid_response" } else { "thinking_only" },
        );
    }

    let truncated = sse(json!({"choices": [{
        "delta": {"tool_calls": [{"index": 0, "id": "c", "type": "function",
            "function": {"name": "create_directory", "arguments": "{\"path\":"}}]},
        "finish_reason": "length"
    }]}));
    let mut stream = AgentStream::new(Protocol::OpenAi);
    assert_eq!(
        stream.feed(format!("{thought}{truncated}").as_bytes(), &mut |_| {})
            .unwrap_err().code,
        "invalid_response"
    );
}
#[test]
fn colab_qwen_keeps_tool_results_and_only_accepts_valid_native_calls() {
    use super::super::agent_colab::{payload, reply};
    use crate::services::agent_types::ModelTurn;
    let call = reply(r#"<tool_call>{"name":"read_file","arguments":{"path":"README.md"}}</tool_call>"#)
        .unwrap().calls.remove(0);
    let body = payload(&[
        ModelTurn {role:"system".into(),content:"Follow project permissions.".into(), ..Default::default()},
        ModelTurn {role:"assistant".into(),tool_calls:vec![call.clone()], ..Default::default()},
        ModelTurn {role:"tool".into(),content:r#"{"status":"denied"}"#.into(),tool_name:Some(call.name),tool_call_id:Some(call.id), ..Default::default()}
    ], false, true).unwrap();
    assert_eq!(body["thinking"], true);
    assert_eq!(body["messages"][1]["tool_calls"][0]["function"]["arguments"]["path"], "README.md");
    assert_eq!(body["messages"][2]["content"], r#"{"status":"denied"}"#);
    assert!(body.get("tools").is_none());
    assert!(reply(r#"<tool_call>{"name":"unregistered_tool","arguments":{}}</tool_call>"#).is_err());
    assert!(reply(r#"<tool_call>{"name":"read_file","arguments":{"path":"README.md"}}"#).is_err());
    assert!(reply("Example:\n```xml\n<tool_call>example</tool_call>\n```").unwrap().calls.is_empty());
    let with_intro = reply("I'll create the core folder now.\n\n<tool_call> {\"name\":\"create_directory\",\"arguments\":{\"path\":\"frontend/core\"}} </tool_call>").unwrap();
    assert_eq!(with_intro.calls[0].arguments["path"], "frontend/core");
    assert_eq!(with_intro.content,"I'll create the core folder now.\n\n");
    assert_eq!(reply("\n  Markdown  \n").unwrap().content,"\n  Markdown  \n");
    assert_eq!(reply("Done.").unwrap().content, "Done.");
    let thought = reply("<think>Check the path first.</think>\n<tool_call>{\"name\":\"list_files\",\"arguments\":{\"path\":\".\"}}</tool_call>").unwrap();
    assert_eq!(thought.thinking.as_deref(), Some("Check the path first."));
    assert_eq!(thought.calls.len(), 1);
    let raw = "\n  **test**\t<example/>  \n";
    let preserved = reply(&format!("<think>{raw}</think>ok")).unwrap();
    assert_eq!(preserved.thinking.as_deref(), Some(raw));
    let group = r#"<tool_call>{"name":"read_file","arguments":{"path":"README.md"}}</tool_call>"#.repeat(9);
    assert_eq!(reply(&group).unwrap().calls.len(), 9);
    assert!(reply(&format!("{group}<tool_call>")).is_err());
    assert_eq!(reply("<think>unfinished").unwrap_err().code, "thinking_only");
}

#[test]
fn api_tool_arguments_preserve_schema_types_in_json_and_gemini_streams() {
    let entries = [
        ("read_tool_catalog", json!({"branch":"web"})),
        ("read_tool_guide", json!({"branch":"web","tool":"web_search"})),
        ("record_intent", json!({"intent":"Research","target":"news","constraints":["today"],"deliverable":"links","next_action":"web"})),
        ("web_search", json!({"query":"Vietnam economy"})),
        ("read_file", json!({"path":"a","limit":10,"offset":2})),
        ("edit_file", json!({"path":"a","old_string":"A","new_string":"B","replace_all":false})),
    ];
    let calls: Vec<_> = entries.iter().enumerate().map(|(i,(name,args))|
        json!({"type":"function","id":format!("call_{i}"),"function":{"name":name,"arguments":args.to_string()}})
    ).collect();
    let mut stream = AgentStream::new(Protocol::OpenAi).with_gemini_tool_calls(true);
    let wire = sse(json!({"choices":[{"delta":{"tool_calls":calls},"finish_reason":"tool_calls"}]}));
    stream.feed(wire.as_bytes(), &mut |_| {}).unwrap();
    let parsed = stream.finish(&mut |_| {}).unwrap();
    let plain = reply(Protocol::OpenAi, &json!({"choices":[{"message":{"role":"assistant","tool_calls":calls},"finish_reason":"tool_calls"}]})).unwrap();
    assert_eq!(parsed.calls, plain.calls);
    for (i, (_, args)) in entries.iter().enumerate() {
        assert_eq!(&parsed.calls[i].arguments, args);
    }
}

#[test]
fn api_tool_arguments_still_reject_invalid_types_and_duplicate_keys() {
    for (name, args) in [
        ("read_tool_guide", r#"{"branch":"web","branch":"web","tool":"web_search"}"#),
        ("read_file", r#"{"path":2}"#),
        ("read_file", r#"{"path":"a","limit":false}"#),
        ("web_search", r#"{"query":["hidden"]}"#),
        ("record_intent", r#"{"intent":"a","target":"b","constraints":[1],"deliverable":"d","next_action":"web"}"#),
    ] {
        let call = json!({"type":"function","id":"call_1","function":{"name":name,"arguments":args}});
        assert!(reply(Protocol::OpenAi,&json!({"choices":[{"message":{"role":"assistant","tool_calls":[call]}}]})).is_err());
    }
}

#[test]
fn gemini_receives_source_verification_rules_before_optional_lookups() {
    let mut target = endpoint();
    target.connection.base_url = "https://generativelanguage.googleapis.com/v1beta/openai/".into();
    target.model_id = "gemini-3.1-flash-lite".into();
    let turns = [
        ModelTurn { role:"system".into(), content:tool_catalog::root().into(), project_selected:Some(false), ..Default::default() },
        ModelTurn { role:"user".into(), content:"Kiểm tra giá vàng, bạc và đồng hôm nay".into(), ..Default::default() },
    ];
    for code in [false,true] {
        let wire = body_for_mode(Protocol::OpenAi, &target, &turns, false, code).unwrap();
        let root = wire["messages"][0]["content"].as_str().unwrap();
        for rule in ["Cite only what you read.", "Keep private data", "read_prompt_document", "query-analysis.md"] {
            assert!(root.contains(rule), "missing root rule: {rule}");
        }
        assert!(!root.contains("web_api") && !root.contains("<tool_guide"));
        assert!(wire.get("tools").is_none() && wire.get("tool_choice").is_none());
        assert_eq!(root, tool_catalog::root());
    }
}

#[test]
fn code_mode_extends_standard_tools_without_changing_their_schemas() {
    let standard = definitions(false);
    let mut extended = definitions(true);
    assert_eq!(extended.len(), standard.len() + 1);
    extended.retain(|tool| tool["name"] != "code_mode");
    assert_eq!(extended, standard);
}

#[test]
fn fresh_turn_exposes_only_initial_lookups_on_each_provider() {
    let turns = [
        ModelTurn { role: "system".into(), content: tool_catalog::root().into(),
            project_selected: Some(true), discovered_tools: tool_catalog::INITIAL_LOOKUPS.map(str::to_owned).into(), ..Default::default() },
        ModelTurn { role: "user".into(), content: "Review this repository".into(), ..Default::default() },
    ];
    for code in [false, true] {
        for protocol in [Protocol::OpenAi, Protocol::Ollama, Protocol::Anthropic] {
            let body = body_for_mode(protocol, &endpoint(), &turns, false, code).unwrap();
            assert_eq!(body["tools"].as_array().unwrap().len(),3);
            assert!(body["tools"].to_string().contains("check_environment"));
            assert!(body["tools"].to_string().contains("read_prompt_document"));
            assert!(body["tools"].to_string().contains("read_execution_memory"));
            assert!(!body["tools"].to_string().contains("read_tool_catalog"));
            let root = if protocol == Protocol::Anthropic {
                &body["system"]
            } else {
                &body["messages"][0]["content"]
            };
            assert_eq!(root, tool_catalog::root());
        }
        let colab = super::super::agent_colab::payload(&turns, code, true).unwrap();
        assert_eq!(colab["messages"][0]["content"], tool_catalog::root());
        assert_eq!(colab["tools"].as_array().unwrap().len(),3);
    }
}
