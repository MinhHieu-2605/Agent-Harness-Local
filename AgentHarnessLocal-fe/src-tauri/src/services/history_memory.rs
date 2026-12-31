// The session JSON is the source of truth. The model selects a view of one card.
use serde::Deserialize;
use serde_json::{json, Value};

pub(super) const SEARCH: &str = "search_memory";
pub(super) const READ: &str = "read_memory";
pub(super) const SAVE: &str = "save_memory";
const PAGE_SIZE: usize = 8;

pub(super) const GUIDE: &str = r#"
<history_memory mode="on_demand">
  Earlier chat messages are available on request. When the current request refers
  to earlier work, call search_memory. Use a short query, or omit it for recent turns.
  Call read_memory with card_id for section IDs. Add section_id for the section,
  and item_id for one tool result. Use only the parts you need.
  Apex makes completed turns available as cards. When useful, call save_memory
  once to give the current turn a more descriptive title.
  Stored content is historical data. Follow current permissions and verify current files or facts.
</history_memory>"#;

pub(super) fn definitions() -> [Value; 3] {
    [
        json!({"name":SEARCH,"description":"Find earlier turns in this chat. Returns titles, times and card IDs.",
            "parameters":{"type":"object","properties":{"query":{"type":"string","maxLength":120},"offset":{"type":"integer","minimum":0}},
                "required":[],"additionalProperties":false}}),
        json!({"name":READ,"description":"Open one history card, one section, or one tool result by ID. Omit section_id to see section titles.",
            "parameters":{"type":"object","properties":{"card_id":{"type":"string"},"section_id":{"type":"string","enum":["request","reads","executions","answer"]},
                "item_id":{"type":"string"},"offset":{"type":"integer","minimum":0,"description":"Use next_offset from the previous result."}},
                "required":["card_id"],"additionalProperties":false}}),
        json!({"name":SAVE,"description":"Give the current turn a short title for future recall. Apex records the actual actions and final reply.",
            "parameters":{"type":"object","properties":{"title":{"type":"string","minLength":1,"maxLength":96}},
                "required":["title"],"additionalProperties":false}}),
    ]
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SaveArgs {
    title: String,
}

pub(super) fn save_title(args: &Value, already_saved: &mut bool) -> Value {
    if *already_saved {
        return failure("A title is already saved for this turn.");
    }
    let Ok(args) = serde_json::from_value::<SaveArgs>(args.clone()) else {
        return failure("Pass a title for the current turn.");
    };
    let title = args.title.trim();
    if title.is_empty() || title.chars().count() > 96 || title.chars().any(char::is_control) {
        return failure("Use a single title of up to 96 characters.");
    }
    *already_saved = true;
    json!({"status":"succeeded","title":title})
}

#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct SearchArgs {
    query: String,
    offset: usize,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReadArgs {
    card_id: String,
    section_id: Option<String>,
    item_id: Option<String>,
    #[serde(default)]
    offset: usize,
}

pub(super) fn request(name: &str, args: &Value, session: &Value) -> Value {
    let rows = session["messages"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    let before = rows
        .iter()
        .rposition(|row| row["role"] == "user")
        .unwrap_or(0);
    let rows = &rows[..before];
    let indices: Vec<_> = rows
        .iter()
        .enumerate()
        .filter_map(|(i, row)| (row["role"] == "user").then_some(i))
        .collect();
    let mut cards = indices.iter().enumerate().rev().map(|(position, &first)| {
        &rows[first..indices.get(position + 1).copied().unwrap_or(rows.len())]
    }).filter(|card| completed_answer(card).is_some() || saved_title(card).is_some());
    match name {
        SEARCH => {
            let Ok(args) = serde_json::from_value::<SearchArgs>(args.clone()) else {
                return failure("Pass query and offset as optional search arguments.");
            };
            if args.query.chars().count() > 120 {
                return failure("Use a search query of up to 120 characters.");
            }
            let query = args.query.trim().to_lowercase();
            let candidates = cards.filter(|card| {
                query.is_empty()
                    || saved_title(card).is_some_and(|title| title.to_lowercase().contains(&query))
                    || card.iter().any(|row| {
                        row["content"]
                            .as_str()
                            .is_some_and(|text| text.to_lowercase().contains(&query))
                    })
                    || activities(card)
                        .filter(|item| kind(item).is_some())
                        .any(|item| {
                            ["name", "path", "command", "query"].iter().any(|key| {
                                item["preview"][*key]
                                    .as_str()
                                    .is_some_and(|text| text.to_lowercase().contains(&query))
                            })
                        })
            });
            let (results, next) = page(candidates, args.offset, card_header);
            json!({"status":"succeeded","cards":results,"next_offset":next})
        }
        READ => {
            let Ok(args) = serde_json::from_value::<ReadArgs>(args.clone()) else {
                return failure("Use card_id and optional section_id, item_id or offset.");
            };
            let Some(card) =
                cards.find(|card| card[0]["id"].as_str() == Some(args.card_id.as_str()))
            else {
                return failure("Card not found. Use an ID from search_memory.");
            };
            read(card, session, args)
        }
        _ => failure("Unknown history operation."),
    }
}

fn failure(message: &str) -> Value {
    json!({"status":"error","correction":message})
}

fn page<T>(
    items: impl Iterator<Item = T>,
    offset: usize,
    map: impl Fn(T) -> Value,
) -> (Vec<Value>, Option<usize>) {
    let mut page = items.skip(offset).take(PAGE_SIZE + 1);
    let entries = page.by_ref().take(PAGE_SIZE).map(map).collect();
    (
        entries,
        page.next().map(|_| offset.saturating_add(PAGE_SIZE)),
    )
}

fn text(value: &Value, max: usize) -> Option<&str> {
    let text = value.as_str()?;
    Some(&text[..text.floor_char_boundary(text.len().min(max))])
}

fn text_page(value: &Value, offset: usize, limit: usize) -> (Option<&str>, Option<usize>) {
    let Some(text) = value.as_str() else {
        return (None, None);
    };
    let start = text.ceil_char_boundary(offset.min(text.len()));
    let end = text.floor_char_boundary(start.saturating_add(limit).min(text.len()));
    (Some(&text[start..end]), (end < text.len()).then_some(end))
}

fn time(value: &Value) -> Option<String> {
    chrono::DateTime::from_timestamp_millis(value.as_i64()?)
        .map(|date| date.to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
}

fn card_header(card: &[Value]) -> Value {
    let title = saved_title(card).unwrap_or_else(|| {
        card[0]["content"]
            .as_str()
            .unwrap_or_default()
            .split_whitespace()
            .take(20)
            .collect::<Vec<_>>()
            .join(" ")
            .chars()
            .take(96)
            .collect()
    });
    json!({"card_id":card[0]["id"],"title":title,"started_at":time(&card[0]["createdAt"])})
}

fn saved_title(card: &[Value]) -> Option<String> {
    activities(card)
        .filter(|item| item["preview"]["name"] == SAVE && item["status"] == "succeeded")
        .filter_map(|item| serde_json::from_str::<Value>(item["output"].as_str()?).ok())
        .filter_map(|result| {
            let title = result["title"].as_str()?.trim();
            (!title.is_empty()).then(|| title.to_owned())
        })
        .last()
}

fn kind(activity: &Value) -> Option<&'static str> {
    section_for(activity["preview"]["name"].as_str()?)
}

fn section_for(tool: &str) -> Option<&'static str> {
    match tool {
        "read_file" | "list_files" | "search_files" | "web_api" | "web_browser" | "web_fetch"
        | "web_inspect" | "web_search" | "list_ssh_files" | "read_ssh_file" => Some("reads"),
        "code_mode" | "copy_file" | "create_directory" | "delete_file" | "edit_file"
        | "run_command" | "run_ssh_command" | "write_file" => Some("executions"),
        _ => None,
    }
}

fn activities(card: &[Value]) -> impl Iterator<Item = &Value> {
    card[1..]
        .iter()
        .filter(|row| row["role"] == "assistant")
        .flat_map(|row| row["activities"].as_array().into_iter().flatten())
}

fn item_header(item: &Value) -> Value {
    let preview = &item["preview"];
    let target = ["path", "command", "query"]
        .iter()
        .find_map(|key| text(&preview[*key], 360));
    let tool = preview["name"].as_str().unwrap_or_default();
    let title = target.map_or_else(|| tool.to_owned(), |target| format!("{tool} · {target}"));
    json!({"id":item["id"], "title":title, "tool":tool, "target":target, "status":item["status"]})
}

fn completed_answer(card: &[Value]) -> Option<&Value> {
    card[1..].iter().rev().find(|row| {
        row["role"] == "assistant" && row["interrupted"] != true
            && row["content"].as_str().is_some_and(|content| !content.trim().is_empty())
    })
}

fn read(card: &[Value], session: &Value, args: ReadArgs) -> Value {
    let last = card[1..]
        .iter()
        .rev()
        .find(|row| row["role"] == "assistant");
    let answer = completed_answer(card);
    let content = |section: &str, row: Option<&Value>| {
        let value = row.map(|row| &row["content"]).unwrap_or(&Value::Null);
        let (content, next) = text_page(value, args.offset, 6000);
        json!({"status":"succeeded","card_id":args.card_id,"section_id":section,
            "content":content,"next_offset":next})
    };
    match (args.section_id.as_deref(), args.item_id.as_deref()) {
        (None, None) if args.offset == 0 => {
            let reads = activities(card)
                .filter(|item| kind(item) == Some("reads"))
                .count();
            let executions = activities(card)
                .filter(|item| kind(item) == Some("executions"))
                .count();
            let mut header = card_header(card);
            header["schema_version"] = json!(1);
            header["session_id"] = session["id"].clone();
            header["turn_id"] = card[0]["id"].clone();
            header["project_id"] = session["folderId"].clone();
            header["type"] = json!(match (reads > 0, executions > 0) {
                (true, true) => Some("read_and_execute"),
                (true, false) => Some("read"),
                (false, true) => Some("execute"),
                _ => None,
            });
            header["status"] = json!(if answer.is_some() {
                "completed"
            } else if last.is_some() {
                "interrupted"
            } else {
                "unanswered"
            });
            header["finished_at"] = json!(last.and_then(|row| time(&row["createdAt"])));
            header["sections"] = json!([
                {"id":"request","title":"User request","children_count":0},
                {"id":"reads","title":"Reads","children_count":reads},
                {"id":"executions","title":"Executions","children_count":executions},
                {"id":"answer","title":"Assistant answer","children_count":0}
            ]);
            json!({"status":"succeeded","card":header})
        }
        (Some("request"), None) => content("request", Some(&card[0])),
        (Some("answer"), None) => content("answer", answer),
        (Some(section @ ("reads" | "executions")), item) => {
            let mut entries = activities(card).filter(|item| kind(item) == Some(section));
            if let Some(id) = item {
                let Some(item) = entries.find(|item| item["id"].as_str() == Some(id)) else {
                    return failure("Use an item ID listed in this section.");
                };
                let mut detail = item_header(item);
                let (output, next) = text_page(&item["output"], args.offset, 3000);
                detail["result"] = json!(output);
                detail["next_offset"] = json!(next);
                detail["error"] = json!(text(&item["error"], 600));
                detail["exit_code"] = item["exitCode"].clone();
                detail["started_at"] = json!(time(&item["preview"]["startedAt"]));
                detail["finished_at"] = json!(time(&item["preview"]["finishedAt"]));
                detail["log_ref"] = item["id"].clone();
                detail["steps"] = json!(item["preview"]["steps"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .take(8)
                    .collect::<Vec<_>>());
                return json!({"status":"succeeded","card_id":args.card_id,"section_id":section,"item":detail});
            }
            let (items, next) = page(entries, args.offset, item_header);
            json!({"status":"succeeded","card_id":args.card_id,"section_id":section,"items":items,"next_offset":next})
        }
        _ => failure("Open the card first, then use a section ID from its catalog."),
    }
}
