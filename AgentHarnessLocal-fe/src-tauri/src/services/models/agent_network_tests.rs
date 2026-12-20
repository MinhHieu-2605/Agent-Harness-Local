use super::super::types::ConnectionConfig;
use super::*;
use serde_json::{json, Value};
use std::{
    io::{Read, Write},
    net::TcpListener,
    thread,
};
fn server(
    responses: Vec<(&'static str, &'static str, String)>,
) -> (String, thread::JoinHandle<Vec<Value>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let handle = thread::spawn(move || {
        responses.into_iter().map(|(status,content_type,body)| {
        let (mut socket,_)=listener.accept().unwrap();
        socket.set_read_timeout(Some(std::time::Duration::from_secs(5))).unwrap();
        let mut bytes=Vec::new();let mut part=[0u8;4096];
        let boundary=loop{let n=socket.read(&mut part).unwrap();assert!(n>0);bytes.extend_from_slice(&part[..n]);if let Some(n)=bytes.windows(4).position(|w|w==b"\r\n\r\n"){break n+4;}};
        let header=std::str::from_utf8(&bytes[..boundary]).unwrap();
        let length=header.lines().find_map(|line|line.to_ascii_lowercase().strip_prefix("content-length:").map(|v|v.trim().parse::<usize>().unwrap())).unwrap_or(0);
        while bytes.len()-boundary<length {let n=socket.read(&mut part).unwrap();assert!(n>0);bytes.extend_from_slice(&part[..n]);}
        let request=if length==0 { Value::Null } else { serde_json::from_slice(&bytes[boundary..boundary+length]).unwrap() };
        write!(socket,"HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",body.len()).unwrap();
        // Real HTTP reads may split a record anywhere, including inside a UTF-8 character.
        for chunk in body.as_bytes().chunks(7){socket.write_all(chunk).unwrap();}
        request
    }).collect()
    });
    (url, handle)
}
fn endpoint(protocol: &str, url: String) -> ChatEndpoint {
    ChatEndpoint {
        connection: ConnectionConfig {
            protocol: protocol.into(),
            base_url: url,
            auth: "none".into(),
            api_key: String::new(),
        },
        model_id: "fixture".into(),
        model_name: "Fixture".into(),
        supports_thinking: true,
    }
}
#[tokio::test]
async fn sends_native_tools_to_each_fake_provider() {
    let fixtures=[("openai","text/event-stream",format!("data: {}\n\ndata: {}\n\n",json!({"choices":[{"index":0,"delta":{"content":"ok","tool_calls":[{"index":0,"id":"c","type":"function","function":{"name":"list_files","arguments":"{\"path\":\".\"}"}}]}}]}),json!({"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}))), ("ollama","application/x-ndjson",format!("{}\n",json!({"message":{"role":"assistant","tool_calls":[{"function":{"name":"list_files","arguments":{"path":"."}}}]},"done":true}))), ("anthropic","application/json",json!({"type":"message","role":"assistant","content":[{"type":"tool_use","id":"c","name":"list_files","input":{"path":"."}}],"stop_reason":"tool_use"}).to_string())];
    for (protocol, kind, response) in fixtures {
        let (url, handle) = server(vec![("200 OK", kind, response)]);
        let mut chunks = Vec::new();
        let result = send_stream(
            &endpoint(protocol, url),
            &[ModelTurn {
                role: "user".into(),
                content: "list".into(),
                discovered_tools: ["copy_file","web_search","web_fetch","web_api","web_browser","edit_file"].map(String::from).into(),
                ..Default::default()
            }],
            false,
            |c| chunks.push(c),
        )
        .await
        .unwrap();
        assert_eq!(result.calls.len(), 1);
        assert_eq!(result.calls[0].name, "list_files");
        let requests = handle.join().unwrap();
        let tools = requests[0]["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 6);
        let schema_for = |name: &str| tools.iter().find_map(|tool| {
            let (tool_name, schema) = if protocol == "anthropic" {
                (&tool["name"], &tool["input_schema"])
            } else {
                (&tool["function"]["name"], &tool["function"]["parameters"])
            };
            (tool_name == name).then_some(schema)
        }).unwrap();
        assert_eq!(schema_for("copy_file")["required"], json!(["source", "destination"]));
        assert_eq!(schema_for("web_search")["required"], json!(["query"]));
        assert_eq!(schema_for("web_fetch")["required"], json!(["url"]));
        for name in ["web_api", "web_browser"] { assert_eq!(schema_for(name)["required"], json!(["url"])); }
        let edit = schema_for("edit_file");
        assert_eq!(edit["required"], json!(["path", "old_string", "new_string"]));
        assert_eq!(edit["properties"]["replace_all"]["type"], "boolean");
        if protocol == "openai" {
            assert_eq!(
                chunks
                    .iter()
                    .map(|c| c.content.as_str())
                    .collect::<String>(),
                "ok"
            );
        }
    }
}
#[tokio::test]
async fn retries_only_rejected_openai_token_parameter_before_stream() {
    let error = json!({"error":{"param":"max_tokens","code":"unsupported_parameter"}}).to_string();
    let success=json!({"choices":[{"message":{"role":"assistant","content":"done"},"finish_reason":"stop"}]}).to_string();
    let (url, handle) = server(vec![
        ("400 Bad Request", "application/json", error),
        ("200 OK", "application/json", success),
    ]);
    let result = send_stream(&endpoint("openai", url), &[], false, |_| {})
        .await
        .unwrap();
    assert_eq!(result.content, "done");
    let requests = handle.join().unwrap();
    assert!(requests[0].get("max_tokens").is_some());
    assert!(requests[1].get("max_tokens").is_none());
    assert_eq!(requests[1]["max_completion_tokens"], 4096);
}

#[tokio::test]
async fn retries_anthropic_adaptive_thinking_only_before_successful_stream() {
    let error=json!({"error":{"type":"invalid_request_error","message":"adaptive thinking is not supported"}}).to_string();
    let success=json!({"role":"assistant","type":"message","stop_reason":"end_turn","content":[{"type":"text","text":"done"}]}).to_string();
    let (url, handle) = server(vec![
        ("400 Bad Request", "application/json", error),
        ("200 OK", "application/json", success),
    ]);
    let result = send_stream(&endpoint("anthropic", url), &[], true, |_| {})
        .await
        .unwrap();
    assert_eq!(result.content, "done");
    let requests = handle.join().unwrap();
    assert_eq!(requests[0]["thinking"]["type"], "adaptive");
    assert_eq!(requests[1]["thinking"]["type"], "enabled");
    assert_eq!(requests[1]["thinking"]["budget_tokens"], 1024);
}
#[tokio::test]
async fn incomplete_stream_keeps_emitted_text_and_never_returns_a_call() {
    let response = format!(
        "data: {}\n\n",
        json!({"choices":[{"index":0,"delta":{"content":"kept","tool_calls":[{"index":0,"id":"c","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"a\"}"}}]}}]})
    );
    let (url, handle) = server(vec![("200 OK", "text/event-stream", response)]);
    let mut chunks = Vec::new();
    let error = send_stream(&endpoint("openai", url), &[], false, |c| chunks.push(c))
        .await
        .unwrap_err();
    assert_eq!(error.code, "stream_incomplete");
    assert_eq!(
        chunks
            .iter()
            .map(|c| c.content.as_str())
            .collect::<String>(),
        "kept"
    );
    assert_eq!(handle.join().unwrap().len(), 1);
}

#[tokio::test]
async fn gemini_retries_thinking_only_with_minimal_reasoning_and_preserves_tools() {
    let thought = json!({"choices": [{"delta": {"content": "I will create a folder.",
        "extra_content": {"google": {"thought": true}}}, "finish_reason": "stop"}]});
    let call = json!({"choices": [{"delta": {"tool_calls": [{
        "index": 0, "id": "c", "type": "function",
        "function": {"name": "create_directory", "arguments": "{\"path\":\"frontend\"}"}
    }]}, "finish_reason": "tool_calls"}]});
    let (url, handle) = server(vec![
        ("200 OK", "text/event-stream", format!("data: {thought}\n\n")),
        ("200 OK", "text/event-stream", format!("data: {call}\n\n")),
    ]);
    let mut endpoint = endpoint(
        "openai",
        "https://generativelanguage.googleapis.com/v1beta/openai".into(),
    );
    endpoint.model_id = "gemini-3.1-flash-lite".into();
    let messages = [ModelTurn {
        role: "user".into(),
        content: "Create the frontend folder.".into(),
        ..Default::default()
    }];
    let protocol = Protocol::OpenAi;
    let body = agent_adapters::body_for_mode(protocol, &endpoint, &messages, true, true).unwrap();
    let result = post_with_fallbacks(
        &reqwest::Client::new(), &endpoint, protocol, url.parse().unwrap(), body, true, |_| {},
    )
    .await
    .unwrap();
    assert!(result.retried_without_thinking);
    assert_eq!(result.calls.len(), 1);
    assert_eq!(result.calls[0].name, "create_directory");
    assert_eq!(result.calls[0].arguments, json!({"path": "frontend"}));

    let requests = handle.join().unwrap();
    assert_eq!(requests[0]["extra_body"]["google"]["thinking_config"]["thinking_level"], "medium");
    assert_eq!(requests[1]["reasoning_effort"], "minimal");
    assert!(requests[1].get("extra_body").is_none());
    assert_eq!(requests[0]["messages"], requests[1]["messages"]);
    assert_eq!(requests[0]["tools"], requests[1]["tools"]);
}

#[tokio::test]
async fn ollama_retries_an_incomplete_tool_batch_as_one_step() {
    let call = |path: &str| json!({"function":{"name":"create_directory","arguments":{"path":path}}});
    let incomplete: Vec<_> = (0..9)
        .map(|index| call(&format!("folder-{index}")))
        .collect();
    let first = format!("{}\n{}\n",
        json!({"message":{"role":"assistant","thinking":"I will create every folder."},"done":false}),
        json!({"message":{"role":"assistant","tool_calls":incomplete},"done":true,"done_reason":"length"}));
    let second = format!("{}\n",
        json!({"message":{"role":"assistant","tool_calls":[call("frontend")]},"done":true}));
    let (url, handle) = server(vec![
        ("200 OK", "application/x-ndjson", first),
        ("200 OK", "application/x-ndjson", second),
    ]);
    let result = send_stream_for_mode(
        &endpoint("ollama", url),
        &[ModelTurn{role:"system".into(),content:"Project rules".into(),..Default::default()}],
        true, true, |_| {},
    ).await.unwrap();
    assert!(result.retried_without_thinking);
    assert_eq!(result.calls.len(), 1);
    assert_eq!(result.calls[0].arguments["path"], "frontend");
    let requests = handle.join().unwrap();
    assert_eq!(requests[0]["think"], true);
    assert_eq!(requests[1]["think"], false);
    let instructions = requests[1]["messages"][0]["content"].as_str().unwrap();
    assert!(instructions.starts_with("Project rules"));
    assert!(instructions.contains("one native tool call"));
    assert_eq!(requests[0]["tools"], requests[1]["tools"]);
}

#[tokio::test]
async fn preflight_reports_catalog_stream_and_inert_tool_call() {
    let catalog = json!({"models":[{"name":"fixture"}]});
    let answer = json!({"message":{"role":"assistant","content":"OK"},"done":true});
    let tool = json!({"message":{"role":"assistant","tool_calls":[{
        "function":{"name":"list_files","arguments":{"path":"."}}
    }]},"done":true});
    let (url, handle) = server(vec![
        ("200 OK", "application/json", catalog.to_string()),
        ("200 OK", "application/x-ndjson", format!("{answer}\n")),
        ("200 OK", "application/x-ndjson", format!("{tool}\n")),
    ]);
    let checks = super::super::preflight::check(&endpoint("ollama", url), None).await.unwrap();
    let report = serde_json::to_value(checks).unwrap();
    for (index, stage) in ["catalog", "stream", "tools"].into_iter().enumerate() {
        assert_eq!(report[index]["stage"], stage);
        assert!(report[index]["latencyMs"].is_u64());
        assert!(report[index]["error"].is_null());
    }
    let requests = handle.join().unwrap();
    assert_eq!(requests[0], Value::Null);
    assert_eq!(requests[1]["stream"], true);
    assert_eq!(requests[1]["think"], false);
    assert!(requests[1]["tools"].is_null());
    assert_eq!(requests[2]["tools"][0]["function"]["name"], "list_files");
    assert_eq!(requests[2]["tools"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn preflight_stops_after_a_missing_model_or_nonstreaming_response() {
    let (url, handle) = server(vec![("200 OK", "application/json", json!({"models":[]}).to_string())]);
    let report = super::super::preflight::check(&endpoint("ollama", url), None).await.unwrap();
    let json = serde_json::to_value(report).unwrap();
    assert_eq!(json.as_array().unwrap().len(), 1);
    assert_eq!(json[0]["error"]["code"], "model_not_listed");
    handle.join().unwrap();

    let (url, handle) = server(vec![
        ("200 OK", "application/json", json!({"models":[{"name":"fixture"}]}).to_string()),
        ("200 OK", "application/json", json!({"message":{"role":"assistant","content":"OK"},"done":true}).to_string()),
    ]);
    let report = super::super::preflight::check(&endpoint("ollama", url), None).await.unwrap();
    let json = serde_json::to_value(report).unwrap();
    assert_eq!(json.as_array().unwrap().len(), 2);
    assert_eq!(json[1]["error"]["code"], "stream_expected");
    handle.join().unwrap();
}

#[tokio::test]
#[ignore = "Requires APEX_OLLAMA_PREFLIGHT_URL and a live qwen3:8b endpoint"]
async fn live_ollama_preflight_checks_saved_model_protocol() {
    let mut endpoint = endpoint("ollama", std::env::var("APEX_OLLAMA_PREFLIGHT_URL").unwrap());
    endpoint.model_id = "qwen3:8b".into();
    let report = super::super::preflight::check(&endpoint, None).await.unwrap();
    let json = serde_json::to_value(report).unwrap();
    println!("{json}");
    assert_eq!(json.as_array().unwrap().len(), 3);
    assert!(json.as_array().unwrap().iter().all(|item| item["latencyMs"].is_u64()));
}

#[tokio::test]
async fn gemini_indexless_tool_call_replays_signature_with_tool_result() {
    let call = json!({"choices":[{"index":0,"delta":{"tool_calls":[{
        "id":"function-call-42","type":"function",
        "function":{"name":"list_files","arguments":"{\"path\":\".\"}"},
        "extra_content":{"google":{"thought_signature":"fixture-signature"}}
    }]}}]});
    let end = json!({"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]});
    let answer = json!({"choices":[{"index":0,"delta":{"content":"Found verified.txt."},"finish_reason":"stop"}]});
    let (url, server) = server(vec![
        ("200 OK","text/event-stream",format!("data: {call}\n\ndata: {end}\n\n")),
        ("200 OK","text/event-stream",format!("data: {answer}\n\n")),
    ]);
    let mut endpoint = endpoint("openai","https://generativelanguage.googleapis.com/v1beta/openai".into());
    endpoint.model_id = "gemini-3.1-flash-lite".into();
    let mut messages = vec![ModelTurn{role:"user".into(),content:"List the files.".into(),..Default::default()}];
    let client = reqwest::Client::new();
    let protocol = Protocol::OpenAi;
    let body = agent_adapters::body(protocol,&endpoint,&messages,true).unwrap();
    let first = post_with_fallbacks(&client,&endpoint,protocol,url.parse().unwrap(),body,true,|_|{}).await.unwrap();
    assert_eq!(first.calls[0].name, "list_files");
    assert_eq!(first.calls[0].arguments, json!({"path":"."}));
    messages.push(ModelTurn{
        role:"assistant".into(),tool_calls:first.calls,gemini_tool_signatures:first.gemini_tool_signatures,..Default::default()
    });
    messages.push(ModelTurn{
        role:"tool".into(),tool_call_id:Some("function-call-42".into()),tool_name:Some("list_files".into()),
        content:"verified.txt".into(),..Default::default()
    });
    let body = agent_adapters::body(protocol,&endpoint,&messages,true).unwrap();
    let second = post_with_fallbacks(&client,&endpoint,protocol,url.parse().unwrap(),body,true,|_|{}).await.unwrap();
    assert_eq!(second.content, "Found verified.txt.");
    let requests = server.join().unwrap();
    assert_eq!(requests[1]["messages"][1]["tool_calls"][0]["extra_content"]["google"]["thought_signature"], "fixture-signature");
    assert_eq!(requests[1]["messages"][2]["tool_call_id"], "function-call-42");
    assert_eq!(requests[1]["messages"][2]["content"], "verified.txt");
}

#[tokio::test]
#[ignore = "requires an explicitly configured Gemini test key and a live API call"]
async fn live_gemini_catalog_then_text() {
    let mut endpoint = endpoint("openai", "https://generativelanguage.googleapis.com/v1beta/openai".into());
    endpoint.model_id = "gemini-3.1-flash-lite".into();
    endpoint.connection.auth = "bearer".into();
    endpoint.connection.api_key = std::env::var("APEX_GEMINI_TEST_KEY").unwrap();
    let mut turns = vec![ModelTurn {
        role:"user".into(),
        content:"Call read_tool_catalog once with branch web. Then respond with the name of the search tool from that catalog. Do not run a web search.".into(),
        ..Default::default()
    }];
    let first = send_stream(&endpoint, &turns, true, |_| {}).await.unwrap();
    assert_eq!(first.calls.len(), 1);
    let call = first.calls[0].clone();
    assert_eq!(call.name, "read_tool_catalog");
    assert_eq!(call.arguments, json!({"branch":"web"}));
    let result = crate::services::tool_catalog::document_lookup(&call.name,&call.arguments, |_| true);
    turns.push(ModelTurn {
        role:"assistant".into(),tool_calls:first.calls,gemini_tool_signatures:first.gemini_tool_signatures,
        ..Default::default()
    });
    turns.push(ModelTurn {
        role:"tool".into(),tool_name:Some(call.name),tool_call_id:Some(call.id),
        content:result.to_string(),..Default::default()
    });
    let reply = send_stream(&endpoint, &turns, true, |_| {}).await.unwrap();
    assert!(reply.content.contains("web_search"));
}

#[tokio::test]
async fn model_diagnostic_records_broken_sse_and_preserves_parser_location() {
    use super::super::response_diagnostic;
    let (url,wire)=server(vec![("200 OK","text/event-stream","data: {\"choices\": [}\n\n".to_owned())]);
    let endpoint=endpoint("openai",url);
    let turns=[ModelTurn{role:"user".into(),content:"test".into(),..Default::default()}];
    let (result,trace)=response_diagnostic::capture(send_stream(&endpoint,&turns,false,|_|{})).await;
    let error=result.err().unwrap();
    assert_eq!(error.code,"invalid_response");
    let info=trace.diagnose(&error,"test",0,true);
    assert!(info.metadata.contains("line 1 column"));
    assert_eq!(info.raw,"data: {\"choices\": [}\n\n");
    wire.join().unwrap();
}

#[tokio::test]
async fn model_http_status_controls_diagnostic_and_retry() {
    use super::super::response_diagnostic;
    for (status, code, retry) in [
        ("402 Payment Required", "payment_required", false),
        ("503 Service Unavailable", "service_unavailable", true),
        ("429 Too Many Requests", "rate_limit", false),
        ("599 Unknown", "http", false),
    ] {
        let (url, wire) = server(vec![(status, "application/json", r#"{"error":"fixture"}"#.into())]);
        let endpoint = endpoint("openai", url);
        let turns = [ModelTurn { role:"user".into(), content:"test".into(), ..Default::default() }];
        let (result, trace) = response_diagnostic::capture(send_stream(&endpoint, &turns, false, |_| {})).await;
        let error = result.err().unwrap();
        assert_eq!(error.code, code);
        let info = trace.diagnose(&error, "test", 0, true);
        let meta: serde_json::Value = serde_json::from_str(&info.metadata).unwrap();
        assert_eq!(meta["http_status"], status[..3].parse::<u16>().unwrap());
        assert_eq!(meta["retrying"], retry);
        assert!(info.raw.contains("fixture"));
        wire.join().unwrap();
    }
}
