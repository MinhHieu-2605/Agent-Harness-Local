// A fixed Ollama test. Tool calls are decoded for verification and never dispatched.
use super::{
    agent_network, catalog, model_timeout,
    chat_types::ChatEndpoint,
    http,
    stream_decoder::StreamChunk,
    types::{ProbeError, Protocol},
    validation,
};
use crate::config::{
    MODEL_CONNECT_TIMEOUT_SECS, MODEL_PROBE_PROMPT, MODEL_PROBE_TOKENS,
    MODEL_TOOL_PROBE_TOKENS,
};
use reqwest::Url;
use serde::Serialize;
use serde_json::{json, Value};
use std::time::{Duration, Instant};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    stage: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    latency_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<ProbeError>,
}

impl Check {
    fn record(stage: &'static str, result: Result<u64, ProbeError>) -> Self {
        match result {
            Ok(latency) => Self {
                stage,
                latency_ms: Some(latency),
                error: None,
            },
            Err(error) => Self {
                stage,
                latency_ms: None,
                error: Some(error),
            },
        }
    }
}

pub async fn check(endpoint: &ChatEndpoint, timeout_seconds: Option<u32>) -> Result<Vec<Check>, ProbeError> {
    let (protocol, base) = validation::connection(&endpoint.connection)?;
    if protocol != Protocol::Ollama {
        return Err(ProbeError::new(
            "preflight_ollama",
            "This check requires a configured Ollama model.",
        ));
    }
    let model = validation::model_id(&endpoint.model_id)?;
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(MODEL_CONNECT_TIMEOUT_SECS))
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .no_proxy()
        .build()
        .map_err(http::network_error)?;
    let connection = endpoint.connection.clone();
    let list_url = http::endpoint(&base, protocol, false);
    let listed_model = model.to_owned();
    let listed = tokio::task::spawn_blocking(move || {
        let client = http::client()?;
        let start = Instant::now();
        let body = http::request(&client, &connection, protocol, list_url, None)?;
        if !catalog::valid_listing(protocol, &body) {
            return Err(ProbeError::new(
                "invalid_response",
                "The server did not return a valid model API response.",
            ));
        }
        let found = body["models"].as_array().is_some_and(|models| {
            models.iter().any(|item| {
                item.get("name")
                    .or_else(|| item.get("model"))
                    .and_then(Value::as_str)
                    == Some(&listed_model)
            })
        });
        if !found {
            return Err(ProbeError::new(
                "model_not_listed",
                "Ollama does not list this Model ID.",
            ));
        }
        Ok(start.elapsed().as_millis() as u64)
    })
    .await
    .map_err(|_| ProbeError::new("internal", "Could not complete the model connection test."))?;

    let mut checks = vec![Check::record("catalog", listed)];
    if checks[0].error.is_some() {
        return Ok(checks);
    }

    let chat_url = http::endpoint(&base, protocol, true);
    let mut body = json!({
        "model": model, "stream": true, "think": false,
        "messages": [{"role": "user", "content": MODEL_PROBE_PROMPT}],
        "options": {"num_predict": MODEL_PROBE_TOKENS}
    });
    let start = Instant::now();
    let mut first_text = None;
    let mut emit_first_text = |chunk: StreamChunk| {
        if !chunk.content.trim().is_empty() && first_text.is_none() {
            first_text = Some(start.elapsed().as_millis() as u64);
        }
    };
    let streamed = model_timeout::wait(timeout_seconds, reply(
        &client,
        endpoint,
        chat_url.clone(),
        &body,
        &mut emit_first_text,
    ))
    .await
    .and_then(|_| {
        first_text
            .ok_or_else(|| ProbeError::new("stream_no_text", "The model did not stream any text."))
    });
    checks.push(Check::record("stream", streamed));
    if checks[1].error.is_some() {
        return Ok(checks);
    }

    body["messages"][0]["content"] =
        "Call list_files exactly once for path \".\". Do not answer in prose.".into();
    body["options"]["num_predict"] = MODEL_TOOL_PROBE_TOKENS.into();
    body["tools"] = json!([{"type":"function","function":{
        "name":"list_files","description":"Synthetic probe that lists a test folder.",
        "parameters":{"type":"object","properties":{"path":{"type":"string"}},"required":["path"],"additionalProperties":false}
    }}]);
    let start = Instant::now();
    let tool = model_timeout::wait(timeout_seconds, reply(&client, endpoint, chat_url, &body, &mut |_| {}))
        .await
        .and_then(|answer| match answer.calls.as_slice() {
            [call] if call.name == "list_files" && call.arguments == json!({"path":"."}) => {
                Ok(start.elapsed().as_millis() as u64)
            }
            _ => Err(ProbeError::new(
                "tool_not_returned",
                "The model did not return the expected test tool call.",
            )),
        });
    checks.push(Check::record("tools", tool));
    Ok(checks)
}

async fn reply(
    client: &reqwest::Client,
    endpoint: &ChatEndpoint,
    url: Url,
    body: &Value,
    emit: &mut (impl FnMut(StreamChunk) + Send),
) -> Result<crate::services::agent_types::ModelToolReply, ProbeError> {
    let response = client
        .post(url)
        .headers(http::headers(&endpoint.connection, Protocol::Ollama)?)
        .json(body)
        .send()
        .await
        .map_err(http::network_error)?;
    agent_network::read_reply(response, Protocol::Ollama, true, false, emit).await
}
