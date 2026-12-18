use super::*;
use quick_xml::{events::Event, Reader, XmlVersion};

pub(super) const INVALID: &str = "Expected valid JSON, RSS or Atom data.";

pub(super) async fn read(input: &str) -> WebResult {
    let (url, response) = public_get(input).await?;
    let status = response.status().as_u16();
    let date = response
        .headers()
        .get(header::DATE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned);
    let bytes = read_body(response).await?;
    let body = std::str::from_utf8(&bytes).map_err(|_| INVALID)?;
    let (format, data) = parse(&url, body)?;
    let received = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    let payload = json!({"stage":"api","status":"succeeded","httpStatus":status,"code":"OK","format":format,"url":url.as_str(),"retrievedAt":received,"serverDate":date,"data":data});
    let raw = payload.to_string();
    if raw.len() > 24_000 {
        return Err("The web response exceeds the size limit.");
    }
    Ok((
        payload,
        format!("{} · {received}\n{url}\n\n{raw}", format.to_uppercase()),
    ))
}

pub(super) fn parse(url: &Url, body: &str) -> Result<(&'static str, Value), &'static str> {
    let body = body.trim_start_matches('\u{feff}').trim();
    if !body.starts_with('<') {
        return serde_json::from_str(body)
            .map(|data| ("json", data))
            .map_err(|_| INVALID);
    }
    let mut reader = Reader::from_str(body);
    reader.config_mut().expand_empty_elements = true;
    let mut stack = Vec::<Vec<u8>>::new();
    let mut kind = None;
    let mut items = Vec::new();
    let mut item = json!({});
    let mut depth = 0;
    let mut text = String::new();
    loop {
        match reader.read_event().map_err(|_| INVALID)? {
            Event::DocType(_) => return Err(INVALID),
            Event::Start(e) => {
                let name = e.local_name().as_ref().as_bytes().to_vec();
                if stack.is_empty() {
                    if kind.is_some() {
                        return Err(INVALID);
                    }
                    kind = Some(match name.as_slice() {
                        b"rss" | b"RDF" => "rss",
                        b"feed" => "atom",
                        _ => return Err(INVALID),
                    });
                }
                if stack.len() >= 64 {
                    return Err(INVALID);
                }
                stack.push(name.clone());
                if depth == 0 && matches!(name.as_slice(), b"entry" | b"item") {
                    depth = stack.len();
                    item = json!({});
                } else if depth > 0 && stack.len() == depth + 1 {
                    text.clear();
                    if name == b"link" {
                        let mut alternate = true;
                        for attr in e.attributes() {
                            let a = attr.map_err(|_| INVALID)?;
                            let v = a
                                .normalized_value(XmlVersion::Implicit1_0)
                                .map_err(|_| INVALID)?;
                            match a.key.as_ref().as_bytes() {
                                b"href" => text = v.into_owned(),
                                b"rel" => alternate = v == "alternate",
                                _ => {}
                            }
                        }
                        if !alternate {
                            text.clear();
                        }
                    }
                }
            }
            Event::Text(t) if depth > 0 => text.push_str(&t.xml10_content()),
            Event::CData(t) if depth > 0 => text.push_str(&t.xml10_content()),
            Event::GeneralRef(r) if depth > 0 => {
                let reference = format!("&{};", r.xml10_content());
                text.push_str(&quick_xml::escape::unescape(&reference).map_err(|_| INVALID)?);
            }
            Event::End(_) => {
                let name = stack.pop().ok_or(INVALID)?;
                if depth == 0 {
                    continue;
                }
                if stack.len() == depth && !text.trim().is_empty() && items.len() < 5 {
                    let key = match name.as_slice() {
                        b"title" => "title",
                        b"description" | b"summary" | b"content" => "summary",
                        b"pubDate" | b"published" | b"date" => "published",
                        b"updated" => "updated",
                        b"link" => {
                            if let Some(link) = url
                                .join(text.trim())
                                .ok()
                                .and_then(|u| public_url(u.as_str()).ok())
                            {
                                item["url"] = json!(link.as_str());
                            }
                            continue;
                        }
                        _ => continue,
                    };
                    let fragment = Html::parse_fragment(&text);
                    item[key] = json!(
                        compact_text(
                            fragment.root_element().text(),
                            if key == "summary" { 650 } else { 220 }
                        )
                        .0
                    );
                } else if stack.len() + 1 == depth {
                    if items.len() < 5 && item != json!({}) {
                        items.push(item.take());
                    }
                    depth = 0;
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    if !stack.is_empty() {
        return Err(INVALID);
    }
    Ok((kind.ok_or(INVALID)?, Value::Array(items)))
}

#[tokio::test]
#[ignore = "requires public HTTPS access"]
async fn live_spot_quote() {
    let (result, _) = read("https://api.coinbase.com/v2/prices/BTC-USD/spot")
        .await
        .unwrap();
    println!("{result}");
    assert_eq!(result["data"]["data"]["base"], "BTC");
    assert_eq!(result["data"]["data"]["currency"], "USD");
    assert!(
        result["data"]["data"]["amount"]
            .as_str()
            .unwrap()
            .parse::<f64>()
            .unwrap()
            > 0.
    );
}
