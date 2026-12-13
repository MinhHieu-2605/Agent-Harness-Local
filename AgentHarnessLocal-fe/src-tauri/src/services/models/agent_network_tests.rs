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
        let length=header.lines().find_map(|line|line.to_ascii_lowercase().strip_prefix("content-length:").map(|v|v.trim().parse::<usize>().unwrap())).unwrap();
        while bytes.len()-boundary<length {let n=socket.read(&mut part).unwrap();assert!(n>0);bytes.extend_from_slice(&part[..n]);}
        let request=serde_json::from_slice(&bytes[boundary..boundary+length]).unwrap();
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
        assert_eq!(tools.len(), 8);
        assert!(tools.iter().any(|tool| {
            let (name, schema) = if protocol == "anthropic" {
                (&tool["name"], &tool["input_schema"])
            } else {
                (&tool["function"]["name"], &tool["function"]["parameters"])
            };
            name == "copy_file" && schema["required"] == json!(["source", "destination"])
        }));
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
