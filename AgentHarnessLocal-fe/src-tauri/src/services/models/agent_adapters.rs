// Native tool schemas and provider history adapters. Text never creates tool calls.
use super::{
    chat_adapters,
    chat_types::ChatEndpoint,
    types::{ProbeError, Protocol},
};
use crate::{
    config::{
        AGENT_MAX_CALLS_PER_REPLY, AGENT_TOOL_CONTENT_BYTES, MODEL_CHAT_CONTEXT_BYTES,
        MODEL_CHAT_MESSAGES, MODEL_CHAT_RESPONSE_BYTES, MODEL_CHAT_TOKENS, MODEL_FIELD_LIMIT,
    },
    services::{agent_types::{ModelToolReply, ModelTurn, ToolCall}, code_mode},
};
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    sync::atomic::{AtomicU64, Ordering},
};

pub fn invalid() -> ProbeError {
    ProbeError::new(
        "invalid_response",
        "The model returned an invalid native tool response.",
    )
}
pub fn large() -> ProbeError {
    ProbeError::new(
        "response_too_large",
        "The model response exceeds the size limit.",
    )
}
pub fn tool_id() -> String {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    format!("ollama_{}", NEXT.fetch_add(1, Ordering::Relaxed))
}
fn definitions(code_mode: bool) -> Vec<Value> {
    let script = code_mode.then(|| json!({
            "name":"code_mode", "description":"Run Python in an offline project box. Use list_files, search_files, read_file and parallel to inspect the read-only snapshot. Return compact results using print. For project changes, call write_file or create_directory as separate native tools under the chat approval policy.",
            "strict":true, "parameters":{"type":"object","properties":{"code":{"type":"string"}},"required":["code"],"additionalProperties":false}
    }));
    let native = [("list_files", r#"List only the immediate entries of a project directory. Pass path "." for the project root, or a relative subdirectory such as "src"."#, vec!["path"]),
     ("read_file", "Read one UTF-8 project file at its relative path. Use a path found by list_files or search_files.", vec!["path"]),
     ("search_files", r#"Find matching lines in project files under a relative directory path. Pass a literal query and use path "." for the project root."#, vec!["path", "query"]),
     ("write_file", "Create or replace a project file, subject to the current approval mode", vec!["path", "content"]),
     ("copy_file", "Copy one regular file directly within the project to a new destination. Use project-relative source and destination paths. Does not overwrite and requires no file contents in the request.", vec!["source", "destination"]),
     ("create_directory", "Create a project directory whose parent already exists, subject to the current approval mode", vec!["path"]),
     ("delete_file", "Delete a regular project file, subject to the current approval mode", vec!["path"]),
     ("run_command", "Run a command in an offline project copy, subject to the current approval mode", vec!["command", "shell"])]
    .into_iter()
    .filter(|(name, _, _)| !code_mode || code_mode::allows_tool(name))
    .map(|(name, description, required)| {
        let properties: serde_json::Map<String,Value> = required.iter().map(|key| (key.to_string(), if *key == "shell" {json!({"type":"string","enum":["bash","powershell"]})} else {json!({"type":"string"})})).collect();
        json!({"name":name,"description":description,"strict":true,"parameters":{"type":"object","properties":properties,"required":required,"additionalProperties":false}})
    });
    script.into_iter().chain(native).collect()
}
// Validate again after assembly: streaming syntax is not an execution authority.
pub fn validate_calls(calls: &[ToolCall]) -> Result<(), ProbeError> {
    if calls.len() > AGENT_MAX_CALLS_PER_REPLY {
        return Err(invalid());
    }
    let mut ids = HashSet::new();
    for call in calls {
        if call.id.is_empty()
            || call.id.len() > MODEL_FIELD_LIMIT
            || call.id.chars().any(char::is_control)
            || !ids.insert(call.id.as_str())
        {
            return Err(invalid());
        }
        let keys: &[&str] = match call.name.as_str() {
            "list_files" | "read_file" | "delete_file" | "create_directory" => &["path"],
            "search_files" => &["path", "query"],
            "write_file" => &["path", "content"],
            "copy_file" => &["source", "destination"],
            "code_mode" => &["code"],
            "run_command" => &["command", "shell"],
            _ => return Err(invalid()),
        };
        let args = call.arguments.as_object().ok_or_else(invalid)?;
        if args.len() != keys.len()
            || keys
                .iter()
                .any(|key| !args.get(*key).is_some_and(Value::is_string))
        {
            return Err(invalid());
        }
        if call.name == "run_command"
            && !matches!(args["shell"].as_str(), Some("bash" | "powershell"))
        {
            return Err(invalid());
        }
        if serde_json::to_vec(&call.arguments)
            .map_err(|_| invalid())?
            .len()
            > AGENT_TOOL_CONTENT_BYTES
        {
            return Err(large());
        }
    }
    Ok(())
}
// Provider blocks remain native-only and must describe the same inert calls we validated.
fn validate_provider_blocks(blocks: &Value, calls: &[ToolCall]) -> Result<(), ProbeError> {
    if serde_json::to_vec(blocks).map_err(|_| invalid())?.len() > MODEL_CHAT_RESPONSE_BYTES {
        return Err(large());
    }
    let blocks = blocks.as_array().ok_or_else(invalid)?;
    let mut native_calls = Vec::new();
    for block in blocks {
        match block["type"].as_str() {
            Some("tool_use") => native_calls.push(ToolCall {
                id: block["id"].as_str().ok_or_else(invalid)?.into(),
                name: block["name"].as_str().ok_or_else(invalid)?.into(),
                arguments: parse_arguments(&block["input"], false)?,
            }),
            Some("thinking") if !calls.is_empty() => {
                if block["thinking"].as_str().is_none()
                    || block["signature"].as_str().is_none_or(str::is_empty)
                {
                    return Err(invalid());
                }
            }
            Some("redacted_thinking") => {
                if block["data"].as_str().is_none_or(str::is_empty) {
                    return Err(invalid());
                }
            }
            Some(_) => {}
            None => return Err(invalid()),
        }
    }
    if native_calls != calls {
        return Err(invalid());
    }
    Ok(())
}
pub fn validate_reply(
    protocol: Protocol,
    mut reply: ModelToolReply,
) -> Result<ModelToolReply, ProbeError> {
    if protocol == Protocol::Ollama {
        for call in &mut reply.calls {
            if call.name == "list_files"
                && call
                    .arguments
                    .as_object()
                    .is_some_and(|args| args.is_empty())
            {
                call.arguments = json!({"path":"."});
            }
        }
    }
    validate_calls(&reply.calls)?;
    if let Some(blocks) = &reply.provider_blocks {
        validate_provider_blocks(blocks, &reply.calls)?;
    }
    if reply.content.len() + reply.thinking.as_ref().map_or(0, String::len)
        > MODEL_CHAT_RESPONSE_BYTES
    {
        return Err(large());
    }
    if reply.content.trim().is_empty() && reply.calls.is_empty() {
        if protocol == Protocol::Ollama
            && reply
                .thinking
                .as_ref()
                .is_some_and(|text| !text.trim().is_empty())
        {
            return Err(ProbeError::new(
                "thinking_only",
                "The model stopped after thinking without answering or calling a tool.",
            ));
        }
        return Err(invalid());
    }
    Ok(reply)
}
#[cfg(test)]
pub fn body(
    protocol: Protocol,
    endpoint: &ChatEndpoint,
    messages: &[ModelTurn],
    thinking: bool,
) -> Result<Value, ProbeError> {
    body_for_mode(protocol, endpoint, messages, thinking, false)
}
pub(super) fn body_for_mode(
    protocol: Protocol,
    endpoint: &ChatEndpoint,
    messages: &[ModelTurn],
    thinking: bool,
    code_mode: bool,
) -> Result<Value, ProbeError> {
    if messages.len() > MODEL_CHAT_MESSAGES {
        return Err(ProbeError::new(
            "context_too_large",
            "The agent conversation exceeds the context limit.",
        ));
    }
    let mut total = 0usize;
    for turn in messages {
        if !matches!(turn.role.as_str(), "system" | "user" | "assistant" | "tool")
            || (!turn.tool_calls.is_empty() && turn.role != "assistant")
            || (turn.role == "tool"
                && (turn.tool_call_id.as_ref().is_none_or(String::is_empty)
                    || turn.tool_name.as_ref().is_none_or(String::is_empty)))
        {
            return Err(invalid());
        }
        validate_calls(&turn.tool_calls)?;
        let turn_bytes = if let Some(blocks) = &turn.provider_blocks {
            if turn.role != "assistant" || protocol != Protocol::Anthropic {
                return Err(invalid());
            }
            validate_provider_blocks(blocks, &turn.tool_calls)?;
            serde_json::to_vec(blocks).map_err(|_| invalid())?.len()
        } else {
            if protocol == Protocol::Anthropic
                && turn.role == "assistant"
                && !turn.tool_calls.is_empty()
                && turn.thinking.as_ref().is_some_and(|text| !text.is_empty())
            {
                return Err(invalid());
            }
            turn.content
                .len()
                .saturating_add(turn.thinking.as_ref().map_or(0, String::len))
                .saturating_add(
                    serde_json::to_vec(&turn.tool_calls)
                        .map_err(|_| invalid())?
                        .len(),
                )
        };
        total = total.saturating_add(turn_bytes);
        if total > MODEL_CHAT_CONTEXT_BYTES {
            return Err(ProbeError::new(
                "context_too_large",
                "The agent conversation exceeds the context limit.",
            ));
        }
    }
    let tools = definitions(code_mode);
    let mut wire = Vec::<Value>::new();
    let mut system = Vec::new();
    for turn in messages {
        if protocol == Protocol::Anthropic {
            if turn.role == "system" {
                system.push(turn.content.as_str());
                continue;
            }
            let (role, mut blocks) = if turn.role == "tool" {
                (
                    "user",
                    vec![
                        json!({"type":"tool_result","tool_use_id":turn.tool_call_id,"content":turn.content}),
                    ],
                )
            } else if turn.role == "assistant" && turn.provider_blocks.is_some() {
                (
                    "assistant",
                    turn.provider_blocks
                        .as_ref()
                        .and_then(Value::as_array)
                        .ok_or_else(invalid)?
                        .clone(),
                )
            } else {
                let mut blocks = Vec::new();
                if !turn.content.is_empty() {
                    blocks.push(json!({"type":"text","text":turn.content}));
                }
                for call in &turn.tool_calls {
                    blocks.push(json!({"type":"tool_use","id":call.id,"name":call.name,"input":call.arguments}));
                }
                (turn.role.as_str(), blocks)
            };
            if let Some(last) = wire.last_mut().filter(|last| last["role"] == role) {
                last["content"]
                    .as_array_mut()
                    .ok_or_else(invalid)?
                    .append(&mut blocks);
            } else {
                wire.push(json!({"role":role,"content":blocks}));
            }
        } else {
            let mut message = json!({"role":turn.role,"content":turn.content});
            if turn.role == "assistant" {
                if let Some(thinking) = turn.thinking.as_ref()
                    .filter(|_| protocol != Protocol::OpenAi || !chat_adapters::is_gemini_flash_lite(endpoint))
                {
                    message[if protocol == Protocol::OpenAi {
                        "reasoning_content"
                    } else {
                        "thinking"
                    }] = json!(thinking);
                }
            }
            if !turn.tool_calls.is_empty() {
                message["tool_calls"]=Value::Array(turn.tool_calls.iter().enumerate().map(|(index,call)| {
                    if protocol==Protocol::OpenAi {json!({"id":call.id,"type":"function","function":{"name":call.name,"arguments":call.arguments.to_string()}})} else {json!({"function":{"index":index,"name":call.name,"arguments":call.arguments}})}
                }).collect());
            }
            if turn.role == "tool" {
                if protocol == Protocol::OpenAi {
                    message["tool_call_id"] = json!(turn.tool_call_id);
                } else {
                    message["tool_name"] = json!(turn.tool_name);
                }
            }
            wire.push(message);
        }
    }
    let mut value = json!({"model":endpoint.model_id,"messages":wire,"stream":true});
    if protocol == Protocol::Anthropic {
        value["system"] = json!(system.join("\n\n"));
        value["tools"] = json!(tools
            .into_iter()
            .map(|mut tool| {
                let schema = tool.as_object_mut().unwrap().remove("parameters").unwrap();
                tool["input_schema"] = schema;
                tool
            })
            .collect::<Vec<_>>());
        value["tool_choice"] = json!({"type":"auto","disable_parallel_tool_use":true});
        value["max_tokens"] = json!(MODEL_CHAT_TOKENS);
        if thinking {
            value["thinking"] = json!({"type":"adaptive"});
        }
    } else {
        value["tools"] = json!(tools
            .into_iter()
            .map(|mut tool| {
                if protocol == Protocol::Ollama {
                    tool.as_object_mut().unwrap().remove("strict");
                }
                json!({"type":"function","function":tool})
            })
            .collect::<Vec<_>>());
        if protocol == Protocol::OpenAi {
            value["parallel_tool_calls"] = json!(false);
            value["tool_choice"] = json!("auto");
            value["max_tokens"] = json!(MODEL_CHAT_TOKENS);
            chat_adapters::apply_openai_thinking(&mut value, endpoint, thinking);
        } else {
            value["options"] = json!({"num_predict":MODEL_CHAT_TOKENS});
            if endpoint.supports_thinking {
                value["think"] = json!(thinking);
            }
        }
    }
    Ok(value)
}
// Reject duplicate keys rather than silently choosing one path/command value.
struct UniqueArguments(Value);
impl<'de> serde::Deserialize<'de> for UniqueArguments {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct ArgumentsVisitor;
        impl<'de> serde::de::Visitor<'de> for ArgumentsVisitor {
            type Value = UniqueArguments;
            fn expecting(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                formatter.write_str("an object of unique string arguments")
            }
            fn visit_map<M: serde::de::MapAccess<'de>>(
                self,
                mut map: M,
            ) -> Result<Self::Value, M::Error> {
                let mut values = serde_json::Map::new();
                while let Some((key, value)) = map.next_entry::<String, String>()? {
                    if values.insert(key, Value::String(value)).is_some() {
                        return Err(serde::de::Error::custom("duplicate tool argument"));
                    }
                }
                Ok(UniqueArguments(Value::Object(values)))
            }
        }
        deserializer.deserialize_map(ArgumentsVisitor)
    }
}
pub fn parse_arguments(value: &Value, string_required: bool) -> Result<Value, ProbeError> {
    if let Some(text) = value.as_str() {
        if text.len() > AGENT_TOOL_CONTENT_BYTES {
            return Err(large());
        }
        serde_json::from_str::<UniqueArguments>(text)
            .map(|args| args.0)
            .map_err(|_| invalid())
    } else if !string_required && value.is_object() {
        Ok(value.clone())
    } else {
        Err(invalid())
    }
}
pub fn reply(protocol: Protocol, value: &Value) -> Result<ModelToolReply, ProbeError> {
    let mut result = ModelToolReply::default();
    match protocol {
        Protocol::OpenAi | Protocol::Ollama => {
            let message = if protocol == Protocol::OpenAi {
                if matches!(
                    value
                        .pointer("/choices/0/finish_reason")
                        .and_then(Value::as_str),
                    Some("length" | "content_filter")
                ) {
                    return Err(invalid());
                }
                value.pointer("/choices/0/message").ok_or_else(invalid)?
            } else {
                if value["done"] != true {
                    return Err(invalid());
                }
                value.get("message").ok_or_else(invalid)?
            };
            if message["role"] != "assistant" {
                return Err(invalid());
            }
            result.content = message
                .get("content")
                .and_then(Value::as_str)
                .unwrap_or("")
                .into();
            result.thinking = if protocol == Protocol::OpenAi {
                chat_adapters::openai_thought(message)
            } else {
                message.get("thinking").and_then(Value::as_str)
            }
            .filter(|s| !s.is_empty())
            .map(str::to_string);
            if let Some(calls) = message.get("tool_calls").filter(|v| !v.is_null()) {
                let calls = calls.as_array().ok_or_else(invalid)?;
                if calls.len() > AGENT_MAX_CALLS_PER_REPLY {
                    return Err(invalid());
                }
                for call in calls {
                    if protocol == Protocol::OpenAi && call["type"] != "function" {
                        return Err(invalid());
                    }
                    let id = if protocol == Protocol::Ollama {
                        call.get("id")
                            .and_then(Value::as_str)
                            .map(str::to_string)
                            .unwrap_or_else(tool_id)
                    } else {
                        call.get("id")
                            .and_then(Value::as_str)
                            .ok_or_else(invalid)?
                            .into()
                    };
                    result.calls.push(ToolCall {
                        id,
                        name: call
                            .pointer("/function/name")
                            .and_then(Value::as_str)
                            .ok_or_else(invalid)?
                            .into(),
                        arguments: parse_arguments(
                            &call["function"]["arguments"],
                            protocol == Protocol::OpenAi,
                        )?,
                    });
                }
            }
        }
        Protocol::Anthropic => {
            if value["role"] != "assistant"
                || value["type"] != "message"
                || matches!(
                    value["stop_reason"].as_str(),
                    Some("max_tokens" | "model_context_window_exceeded")
                )
            {
                return Err(invalid());
            }
            result.provider_blocks = Some(value.get("content").ok_or_else(invalid)?.clone());
            for block in value["content"].as_array().ok_or_else(invalid)? {
                match block["type"].as_str() {
                    Some("text") => result
                        .content
                        .push_str(block["text"].as_str().ok_or_else(invalid)?),
                    Some("thinking") => result
                        .thinking
                        .get_or_insert_with(String::new)
                        .push_str(block["thinking"].as_str().ok_or_else(invalid)?),
                    Some("tool_use") => {
                        if result.calls.len() >= AGENT_MAX_CALLS_PER_REPLY {
                            return Err(invalid());
                        }
                        result.calls.push(ToolCall {
                            id: block["id"].as_str().ok_or_else(invalid)?.into(),
                            name: block["name"].as_str().ok_or_else(invalid)?.into(),
                            arguments: parse_arguments(&block["input"], false)?,
                        });
                    }
                    _ => {}
                }
            }
        }
    }
    if protocol == Protocol::Ollama
        && value["done_reason"] == "length"
        && (!result.calls.is_empty()
            || !result.content.trim().is_empty()
            || result
                .thinking
                .as_ref()
                .is_none_or(|text| text.trim().is_empty()))
    {
        return Err(invalid());
    }
    validate_reply(protocol, result)
}
#[cfg(test)]
#[path = "agent_protocol_tests.rs"]
mod tests;
