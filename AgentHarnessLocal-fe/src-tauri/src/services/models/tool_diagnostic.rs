// Chỉ mô tả lời gọi đã bị từ chối. Không sửa tham số hay thực thi công cụ.
use super::{agent_adapters::definitions, response_diagnostic};
use crate::services::{agent_types::ToolCall, task_intent};
use serde_json::{json, Value};

// Chỉ chuyển định danh đơn giản vào chỉ dẫn thử lại. Dữ liệu gốc ở log riêng.
fn identifier(text: &str) -> &str {
    if !text.is_empty()
        && text.len() <= 64
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_-.".contains(&b))
    {
        text
    } else {
        "<invalid identifier>"
    }
}

fn issue(field: &str, expected: &str) -> Value {
    json!({"field":identifier(field),"expected":expected})
}

pub(super) fn reject(call: &ToolCall, index: usize, count: usize, id_error: bool) {
    let name = call.name.as_str();
    let mut report = json!({"tool":identifier(name),"call_index":index+1,"batch_size":count,"code":"INVALID_TOOL_ARGUMENTS"});
    if id_error {
        report["code"] = json!("INVALID_TOOL_CALL_ID");
        report["issues"] = json!([issue(
            "id",
            "unique non-empty call ID without control characters"
        )]);
    } else if let Some(def) = definitions(name == "code_mode")
        .into_iter()
        .find(|d| d["name"] == name)
    {
        report["issues"] = json!(issues(name, &call.arguments, &def["parameters"]));
    } else {
        report["code"] = json!("UNKNOWN_TOOL");
        report["message"] =
            json!("No registered tool has this name. A catalog branch is not an executable tool.");
    }
    response_diagnostic::tool_error(report, name, &call.arguments);
}

fn issues(name: &str, args: &Value, schema: &Value) -> Vec<Value> {
    let Some(fields) = args.as_object() else {
        return vec![issue("arguments", "JSON object")];
    };
    let mut errors = vec![];
    let properties = &schema["properties"];
    for key in schema["required"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
    {
        if !fields.contains_key(key) && !(name == "code_mode" && key == "language") {
            errors.push(issue(key, "required field is missing"));
        }
    }
    for (key, value) in fields {
        let Some(rule) = properties.get(key) else {
            errors.push(issue(key, "unexpected field, remove it"));
            if errors.len() >= 12 {
                break;
            }
            continue;
        };
        let text = value.as_str().unwrap_or_default();
        let expected = if let Some(choices) = rule["enum"].as_array() {
            (!choices.contains(value)).then(|| format!("one of {}", rule["enum"]))
        } else {
            match rule["type"].as_str() {
                Some("string") if !value.is_string() => Some("string".into()),
                Some("boolean") if !value.is_boolean() => Some("boolean".into()),
                Some("integer") if !value.as_u64().is_some_and(|n| n > 0 && usize::try_from(n).is_ok()) => {
                    Some("positive integer".into())
                }
                Some("array") if !value.as_array().is_some_and(|a| a.len() <= 6 && a.iter().all(|v| v.as_str().is_some_and(|s| valid_text(s,320)))) => {
                    Some("up to 6 nonempty strings, each at most 320 bytes without control characters".into())
                }
                _ if name == task_intent::TOOL && value.is_string() && !valid_text(text,600) => {
                    Some("nonempty text up to 600 bytes without control characters".into())
                }
                _ if key == "section_id" && text.is_empty() => Some("nonempty section ID".into()),
                _ if rule["maxLength"].as_u64().is_some_and(|n| text.chars().count() as u64 > n) => {
                    Some(format!("at most {} characters",rule["maxLength"]))
                }
                _ => None,
            }
        };
        if let Some(expected) = expected {
            errors.push(issue(key, &expected))
        }
        if errors.len() >= 12 {
            break;
        }
    }
    if name == "read_tool_guide" && errors.is_empty() {
        errors.push(issue("tool", "registered tool name from the selected branch"));
    }
    errors
}
fn valid_text(s: &str, max: usize) -> bool {
    let s = s.trim();
    !s.is_empty() && s.len() <= max && !s.chars().any(char::is_control)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::models::agent_colab;

    #[tokio::test]
    async fn attributes_invalid_catalog_and_argument_types_without_echoing_values() {
        for (name, args, key) in [
            (
                "read_tool_guide",
                json!({"branch":"web","tool":"fixture-private"}),
                "tool",
            ),
            ("read_tool_catalog", json!({"level":"2","branch":"web"}), "level"),
            (
                "record_intent",
                json!({"intent":"x","target":"y","next_action":"web","deliverable":"z","constraints":[true]}),
                "constraints",
            ),
            (
                "run_command",
                json!({"shell":"fixture-private","command":"false"}),
                "shell",
            ),
            (
                "web_fetch",
                json!({"url":"fixture-private","section_id":""}),
                "section_id",
            ),
            (
                "web_search",
                json!({"query":"fixture-private","source":"invalid"}),
                "source",
            ),
        ] {
            let raw = format!(r#"<tool_call>{{"name":"{name}","arguments":{args}}}</tool_call>"#);
            let (result, trace) =
                response_diagnostic::capture(async { agent_colab::reply(&raw) }).await;
            let log = trace.diagnose(&result.unwrap_err(), "fixture", 0, true);
            let info: Value = serde_json::from_str(&log.metadata).unwrap();
            assert_eq!(info["tool_error"]["issues"][0]["field"], key);
            assert!(!log.feedback.contains("fixture-private"));
        }
    }
}
