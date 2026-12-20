use super::{
    agent_colab, chat_network,
    chat_types::{ChatEndpoint, ChatTurn},
    model_timeout, types::ProbeError,
};
use crate::{config::COLAB_AGENT_INPUT_TOKENS, services::colab_mcp::ColabMcp};
use serde_json::json;

const OUTPUT_TOKENS: u32 = 512;
const INSTRUCTIONS: &str =
    "Answer briefly in the same language as the user's message, unless the user explicitly requests a different language.";

fn messages(prompt: &str) -> Result<[ChatTurn; 2], ProbeError> {
    let prompt = prompt.trim();
    if prompt.is_empty() || prompt.len() > 8 * 1024 {
        return Err(ProbeError::new("preview_prompt", "Enter a short test message."));
    }
    Ok([
        ChatTurn { role: "system".into(), content: INSTRUCTIONS.into(), code_mode: false },
        ChatTurn { role: "user".into(), content: prompt.into(), code_mode: false },
    ])
}

pub(crate) async fn endpoint(
    endpoint: &ChatEndpoint,
    prompt: &str,
    seconds: Option<u32>,
) -> Result<String, ProbeError> {
    let messages = messages(prompt)?;
    let reply = model_timeout::wait(
        seconds,
        chat_network::send_request(endpoint, &messages, false, Some(OUTPUT_TOKENS), |_| {}),
    ).await?;
    text(reply.content)
}

pub(crate) async fn colab(
    colab: &ColabMcp,
    selected: crate::services::colab_mcp::ColabModel<'_>,
    prompt: &str,
    seconds: Option<u32>,
) -> Result<String, ProbeError> {
    let messages = messages(prompt)?.map(|turn| json!({"role": turn.role, "content": turn.content}));
    let generation = colab.connection_generation()?;
    let payload = json!({
        "model": selected.repo,
        "messages": messages,
        "tools": [],
        "inputTokens": COLAB_AGENT_INPUT_TOKENS,
        "outputTokens": OUTPUT_TOKENS,
        "thinking": false,
    });
    let response = colab.model_request(Some(generation), payload, seconds).await?;
    text(agent_colab::reply(&response)?.content)
}

fn text(content: String) -> Result<String, ProbeError> {
    if content.trim().is_empty() {
        return Err(ProbeError::new("invalid_response", "The model returned no text response."));
    }
    Ok(content)
}
