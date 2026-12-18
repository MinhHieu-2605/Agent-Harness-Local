// Public web retrieval runs in the native host. The command and Code Mode sandboxes stay offline.
use reqwest::{header, redirect, Client, Response, Url};
use scraper::{ElementRef, Html, Selector};
use serde_json::{json, Value};
use std::{collections::HashSet, net::IpAddr, time::Duration};

mod structured;
mod browser;

const DNS_TIMEOUT: Duration = Duration::from_secs(4);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(6);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);
const BODY_TIMEOUT: Duration = Duration::from_secs(7);
const OPERATION_TIMEOUT: Duration = Duration::from_secs(30);
const DNS_TIMEOUT_ERROR: &str = "Timed out resolving the website hostname.";
const CONNECT_TIMEOUT_ERROR: &str = "Timed out connecting to the website.";
const RESPONSE_TIMEOUT_ERROR: &str = "Timed out waiting for the website response.";
const BODY_TIMEOUT_ERROR: &str = "Timed out reading the website response body.";
const BODY_RETRY_TIMEOUT_ERROR: &str = "Timed out reading the response body after one retry.";
const OPERATION_TIMEOUT_ERROR: &str = "The overall web operation timed out.";
const MAX_BODY_BYTES: usize = 1024 * 1024;
const MAX_PAGE_BYTES: usize = 7_000;
const MAX_EXTRACTED_BYTES: usize = 96_000;
const SEARCH_ENDPOINT: &str = "https://api.search.brave.com/res/v1/web/search";
pub(super) const MAX_PARALLEL: usize = 3;
type WebResult = Result<(Value, String), &'static str>;

pub(super) fn is_tool(name: &str) -> bool {
    matches!(name, "web_search" | "web_inspect" | "web_fetch" | "web_browser" | "web_api")
}

pub(super) fn error_details(problem: &str) -> (u16, &'static str) {
    match problem {
        structured::INVALID => (422, "INVALID_API_DATA"),
        browser::MISSING => (503, "BROWSER_UNAVAILABLE"),
        browser::FAILED => (502, "RENDER_FAILED"),
        VERIFY | VERIFY_200 | VERIFY_202 | DENIED_401 | DENIED_403 => (403, "SEARCH_BLOCKED"),
        "The page did not return readable content." => (422, "PAGE_UNREADABLE"),
        "The website denied access." => (403, "PAGE_BLOCKED"),
        "The web page was not found." => (404, "PAGE_NOT_FOUND"),
        "Only public HTTPS hostnames on the default port are supported."
        | "The page does not resolve exclusively to public addresses." => (403, "URL_BLOCKED"),
        "Enter a valid public HTTPS URL."
        | "Use a web search query between 1 and 600 characters and at most 75 words." => {
            (400, "INVALID_INPUT")
        }
        "The requested section was not found." => (422, "SECTION_NOT_FOUND"),
        "Only HTML, plain text, and Markdown pages are supported." => (422, "UNSUPPORTED_CONTENT"),
        "The page does not contain readable text." => (422, "PAGE_UNREADABLE"),
        "Brave Search reached its rate or quota limit." | "Search rate limited the request." => {
            (429, "RATE_LIMITED")
        }
        "Brave Search rejected the configured API key." => (403, "PROVIDER_AUTH"),
        "The web response exceeds the size limit." => (413, "RESPONSE_TOO_LARGE"),
        DNS_TIMEOUT_ERROR
        | CONNECT_TIMEOUT_ERROR
        | RESPONSE_TIMEOUT_ERROR
        | BODY_TIMEOUT_ERROR
        | BODY_RETRY_TIMEOUT_ERROR
        | OPERATION_TIMEOUT_ERROR => (504, "WEB_TIMEOUT"),
        _ => (502, "UPSTREAM_ERROR"),
    }
}

pub(super) fn failure_phase(problem: &str) -> &'static str {
    match problem {
        DNS_TIMEOUT_ERROR | "Could not resolve the web page hostname." => "dns",
        CONNECT_TIMEOUT_ERROR | "Could not connect to the website." => "connect",
        BODY_TIMEOUT_ERROR
        | BODY_RETRY_TIMEOUT_ERROR
        | "Could not read the web response."
        | "The web response exceeds the size limit." => "body",
        "The page does not contain readable text." | "The requested section was not found." => {
            "content"
        }
        OPERATION_TIMEOUT_ERROR => "operation",
        _ => "response",
    }
}

pub(super) fn page_recovery(code: &str) -> bool {
    matches!(
        code,
        "WEB_TIMEOUT"
            | "PAGE_BLOCKED"
            | "PAGE_UNREADABLE"
            | "PAGE_NOT_FOUND"
            | "UNSUPPORTED_CONTENT"
            | "RESPONSE_TOO_LARGE"
            | "UPSTREAM_ERROR"
    )
}

pub(super) fn browser_page_url(value: &str) -> Option<Url> {
    public_url(value).ok()
}

fn request_error(error: reqwest::Error) -> &'static str {
    if error.is_timeout() {
        if error.is_connect() {
            CONNECT_TIMEOUT_ERROR
        } else {
            RESPONSE_TIMEOUT_ERROR
        }
    } else if error.is_connect() {
        "Could not connect to the website."
    } else {
        "Could not receive the website response."
    }
}

async fn retry_body<T, F>(mut attempt: impl FnMut() -> F) -> Result<T, &'static str>
where
    F: std::future::Future<Output = Result<T, &'static str>>,
{
    match attempt().await {
        Err(BODY_TIMEOUT_ERROR) => attempt().await.map_err(|error| {
            if error == BODY_TIMEOUT_ERROR {
                BODY_RETRY_TIMEOUT_ERROR
            } else {
                error
            }
        }),
        result => result,
    }
}

pub(super) fn manual_search_url(query: &str) -> Url {
    let mut url = Url::parse("https://duckduckgo.com/").expect("public search URL");
    url.query_pairs_mut().append_pair("q", query);
    url
}

fn html_results(source: &str) -> Result<Vec<Value>, &'static str> {
    let document = Html::parse_document(source);
    let select = |pattern| Selector::parse(pattern).expect("static search selector");
    let mut seen = HashSet::new();
    let results = document
        .select(&select(".result"))
        .filter_map(|result| {
            let link = result.select(&select(".result__a")).next()?;
            let raw = link.value().attr("href")?;
            let target = manual_search_url("").join(raw).ok()?;
            let url = if matches!(
                target.host_str(),
                Some("duckduckgo.com" | "html.duckduckgo.com")
            ) && target.path().starts_with("/l/")
            {
                let (_, url) = target.query_pairs().find(|(name, _)| name == "uddg")?;
                public_url(&url).ok()?
            } else {
                public_url(target.as_str()).ok()?
            };
            if !seen.insert(url.clone()) {
                return None;
            }
            let title = compact_text(link.text(), 200).0;
            let snippet = result
                .select(&select(".result__snippet"))
                .next()
                .map(|node| compact_text(node.text(), 500).0)
                .unwrap_or_default();
            Some(json!({"title":title,"url":url.as_str(),"snippet":snippet}))
        })
        .take(5)
        .collect::<Vec<_>>();
    if results.is_empty()
        && document.select(&select("#challenge-form, .anomaly-modal, [id*=captcha]")).next().is_some()
    {
        return Err(VERIFY);
    }
    if results.is_empty()
        && document
            .select(&select(".no-results, .results--main"))
            .next()
            .is_none()
    {
        return Err("The search provider returned an unrecognized response.");
    }
    Ok(results)
}

const VERIFY: &str = "Search requires manual verification.";
const VERIFY_200: &str = "DuckDuckGo HTTP 200 · Search requires manual verification.";
const VERIFY_202: &str = "DuckDuckGo HTTP 202 · Search requires manual verification.";
const DENIED_401: &str = "DuckDuckGo HTTP 401 · Search access denied.";
const DENIED_403: &str = "DuckDuckGo HTTP 403 · Search access denied.";

fn parse_search_html(status: u16, body: &str) -> Result<Vec<Value>, &'static str> {
    html_results(body).map_err(|problem| match (problem, status) {
        (VERIFY, 200) => VERIFY_200,
        (VERIFY, 202) => VERIFY_202,
        _ => problem,
    })
}

// Scoped to one agent turn. Previous links are candidates, never new search hits.
#[derive(Default)]
pub(super) struct SearchState {
    blocked: Option<&'static str>,
    urls: Vec<String>,
}

impl SearchState {
    pub(super) fn remember(&mut self, data: &Value) {
        if let Some(results) = data["results"].as_array() {
            for url in results.iter().rev().filter_map(|item| item["url"].as_str()) {
                self.urls.retain(|old| old != url);
                self.urls.insert(0, url.to_owned());
            }
            self.urls.truncate(5);
        }
    }

    pub(super) fn skipped(&self, source: Option<&str>) -> Option<&'static str> {
        if source == Some("wikipedia") { None } else { self.blocked }
    }

    pub(super) fn block(&mut self, problem: &'static str, error: &mut Value) {
        self.blocked = Some(problem);
        error["provider"] = json!("duckduckgo");
        error["providerHttpStatus"] = match problem {
            VERIFY_200 => json!(200),
            VERIFY_202 => json!(202),
            DENIED_401 => json!(401),
            DENIED_403 => json!(403),
            _ => Value::Null,
        };
        error["previousUrls"] = json!(self.urls);
        error["nextAction"] = json!(if self.urls.is_empty() {
            "Use source=wikipedia if suitable or request manual verification. Do not repeat the blocked search."
        } else {
            "Select a relevant previousUrls link, read its web_fetch guide if needed, then call web_fetch. If none fit, use source=wikipedia if suitable or request manual verification."
        });
    }
}

async fn public_search(query: &str) -> WebResult {
    let mut endpoint =
        Url::parse("https://html.duckduckgo.com/html/").expect("public search endpoint");
    endpoint.query_pairs_mut().append_pair("q", query);
    let response = client()
        .build()
        .map_err(|_| "Could not initialize web search.")?
        .get(endpoint)
        .send()
        .await
        .map_err(request_error)?;
    match response.status().as_u16() {
        401 => return Err(DENIED_401),
        403 => return Err(DENIED_403),
        429 => return Err("Search rate limited the request."),
        _ if !response.status().is_success() => {
            return Err("The search provider did not return results.")
        }
        _ => {}
    }
    let status = response.status().as_u16();
    let body = read_body(response).await?;
    let results = parse_search_html(status, &String::from_utf8_lossy(&body))?;
    Ok(search_response(query, results, "duckduckgo"))
}

// Wikimedia exposes a public search API for encyclopedia articles.
async fn encyclopedia_search(query: &str) -> WebResult {
    let mut endpoint =
        Url::parse("https://en.wikipedia.org/w/api.php").expect("Wikimedia endpoint");
    endpoint.query_pairs_mut().extend_pairs([
        ("action", "query"),
        ("list", "search"),
        ("srsearch", query),
        ("srlimit", "5"),
        ("srprop", "snippet"),
        ("format", "json"),
    ]);
    let response = client()
        .user_agent("ApexLocal/0.1 (https://github.com/MinhHieu-2605/Agent-Harness-Local)")
        .build()
        .map_err(|_| "Could not initialize web search.")?
        .get(endpoint)
        .send()
        .await
        .map_err(request_error)?;
    if response.status().as_u16() == 429 {
        return Err("Search rate limited the request.");
    }
    if !response.status().is_success() {
        return Err("The search provider did not return results.");
    }
    let data: Value = serde_json::from_slice(&read_body(response).await?)
        .map_err(|_| "The search provider returned an unrecognized response.")?;
    let records = data
        .pointer("/query/search")
        .and_then(Value::as_array)
        .ok_or("The search provider returned an unrecognized response.")?;
    let results = records.iter().filter_map(|record| {
        let title = record["title"].as_str()?;
        let page_id = record["pageid"].as_u64()?;
        let fragment = Html::parse_fragment(record["snippet"].as_str().unwrap_or_default());
        let snippet = compact_text(fragment.root_element().text(), 500).0;
        Some(json!({"title":title,"url":format!("https://en.wikipedia.org/?curid={page_id}"),"snippet":snippet}))
    }).take(5).collect();
    Ok(search_response(query, results, "wikipedia"))
}

fn search_response(query: &str, results: Vec<Value>, provider: &str) -> (Value, String) {
    let summary = if results.is_empty() {
        "No matching public sources found.".into()
    } else {
        results
            .iter()
            .map(|item| {
                format!(
                    "{}\n{}",
                    item["title"].as_str().unwrap_or_default(),
                    item["url"].as_str().unwrap_or_default()
                )
            })
            .collect::<Vec<_>>()
            .join("\n\n")
    };
    let outcome = if results.is_empty() {
        "SEARCH_EMPTY"
    } else {
        "OK"
    };
    (
        json!({"status":"succeeded","stage":"search","code":outcome,"httpStatus":200,
        "query":query,"provider":provider,"aiAnswer":null,"results":results}),
        summary,
    )
}

fn client() -> reqwest::ClientBuilder {
    Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .connect_timeout(CONNECT_TIMEOUT)
        .redirect(redirect::Policy::none())
        .no_proxy()
        .user_agent("Apex Local Web Research")
}

fn public_url(value: &str) -> Result<Url, &'static str> {
    let mut url = Url::parse(value).map_err(|_| "Enter a valid public HTTPS URL.")?;
    if url.scheme() != "https"
        || url.domain().is_none_or(|domain| !domain.contains('.'))
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
        || url.as_str().len() > 2048
    {
        return Err("Only public HTTPS hostnames on the default port are supported.");
    }
    url.set_fragment(None);
    Ok(url)
}

fn public_address(address: IpAddr) -> bool {
    match address {
        IpAddr::V4(ip) => {
            let [a, b, c, _] = ip.octets();
            !matches!(
                (a, b, c),
                (0 | 10 | 127 | 224..=255, _, _)
                    | (100, 64..=127, _)
                    | (169, 254, _)
                    | (172, 16..=31, _)
                    | (192, 0, 0 | 2)
                    | (192, 88, 99)
                    | (192, 168, _)
                    | (198, 18 | 19, _)
                    | (198, 51, 100)
                    | (203, 0, 113)
            )
        }
        IpAddr::V6(ip) => {
            let [a, b, ..] = ip.segments();
            (0x2000..=0x3fff).contains(&a)
                && a != 0x2002
                && a != 0x3fff
                && !(a == 0x2001 && (b < 0x0200 || b == 0x0db8))
        }
    }
}

// Some servers send gzip even when no compression was requested.
fn decode_body(body: Vec<u8>, encoding: &str) -> Result<Vec<u8>, &'static str> {
    use std::io::Read;
    let encoding = encoding.trim();
    if encoding.eq_ignore_ascii_case("gzip") || body.starts_with(&[0x1f, 0x8b]) {
        let mut decoded = Vec::new();
        flate2::read::MultiGzDecoder::new(&body[..])
            .take(MAX_BODY_BYTES as u64 + 1)
            .read_to_end(&mut decoded)
            .map_err(|_| "The page does not contain readable text.")?;
        if decoded.len() > MAX_BODY_BYTES {
            return Err("The web response exceeds the size limit.");
        }
        return Ok(decoded);
    }
    if !encoding.is_empty() && !encoding.eq_ignore_ascii_case("identity") {
        return Err("The page does not contain readable text.");
    }
    Ok(body)
}

async fn read_body(mut response: Response) -> Result<Vec<u8>, &'static str> {
    if response
        .content_length()
        .is_some_and(|size| size > MAX_BODY_BYTES as u64)
    {
        return Err("The web response exceeds the size limit.");
    }
    tokio::time::timeout(BODY_TIMEOUT, async {
        let mut body = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|error| {
            if error.is_timeout() {
                BODY_TIMEOUT_ERROR
            } else {
                "Could not read the web response."
            }
        })? {
            if body.len() + chunk.len() > MAX_BODY_BYTES {
                return Err("The web response exceeds the size limit.");
            }
            body.extend_from_slice(&chunk);
        }
        let encoding = response
            .headers()
            .get(header::CONTENT_ENCODING)
            .map(|value| value.to_str().unwrap_or("unknown"))
            .unwrap_or_default();
        decode_body(body, encoding)
    })
    .await
    .map_err(|_| BODY_TIMEOUT_ERROR)?
}

fn compact_text(text: impl Iterator<Item = impl AsRef<str>>, limit: usize) -> (String, bool) {
    let mut result = String::new();
    for part in text {
        for word in part.as_ref().split_whitespace() {
            let available = limit.saturating_sub(result.len() + usize::from(!result.is_empty()));
            if word.len() > available {
                if available > 0 {
                    if !result.is_empty() {
                        result.push(' ');
                    }
                    result.push_str(&word[..word.floor_char_boundary(available)]);
                }
                return (result, true);
            }
            if !result.is_empty() {
                result.push(' ');
            }
            result.push_str(word);
        }
    }
    (result, false)
}

fn extract_page(source: &str) -> (String, String, bool) {
    let document = Html::parse_document(source);
    let title_selector = Selector::parse("title").expect("static title selector");
    let title = document
        .select(&title_selector)
        .next()
        .map(|node| compact_text(node.text(), 200).0)
        .unwrap_or_default();
    let root = content_root(&document);
    let visible = root.descendants().filter_map(|node| {
        let text = node.value().as_text()?;
        let hidden = node
            .ancestors()
            .filter_map(|parent| parent.value().as_element())
            .any(|element| {
                matches!(
                    element.name(),
                    "script"
                        | "style"
                        | "noscript"
                        | "nav"
                        | "footer"
                        | "aside"
                        | "svg"
                        | "template"
                ) || element.attr("hidden").is_some()
                    || element.attr("aria-hidden") == Some("true")
            });
        (!hidden).then_some(&**text)
    });
    let (text, truncated) = compact_text(visible, MAX_EXTRACTED_BYTES);
    (title, text, truncated)
}

fn search_results(value: &Value) -> Vec<Value> {
    let selector = Selector::parse("html").expect("static fragment root selector");
    let clean = |input: &str, limit| {
        let fragment = Html::parse_fragment(input);
        fragment
            .select(&selector)
            .next()
            .map(|root| compact_text(root.text(), limit).0)
            .unwrap_or_default()
    };
    let mut seen = HashSet::new();
    value["web"]["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| {
            let url = public_url(item["url"].as_str()?).ok()?;
            if !seen.insert(url.clone()) {
                return None;
            }
            Some(json!({
                "url": url.as_str(),
                "title": clean(item["title"].as_str().unwrap_or_default(), 200),
                "snippet": clean(item["description"].as_str().unwrap_or_default(), 500),
            }))
        })
        .take(5)
        .collect()
}

async fn search(query: &str, key: &str) -> WebResult {
    let query = query.trim();
    if query.is_empty() || query.chars().count() > 600 || query.split_whitespace().count() > 75 {
        return Err("Use a web search query between 1 and 600 characters and at most 75 words.");
    }
    let mut endpoint = Url::parse(SEARCH_ENDPOINT).expect("static Brave Search URL");
    endpoint.query_pairs_mut().extend_pairs([
        ("q", query),
        ("count", "5"),
        ("country", "ALL"),
        ("extra_snippets", "false"),
    ]);
    let response = client()
        .build()
        .map_err(|_| "Could not initialize web search.")?
        .get(endpoint)
        .header("X-Subscription-Token", key)
        .header(header::ACCEPT, "application/json")
        .send()
        .await
        .map_err(request_error)?;
    match response.status().as_u16() {
        401 | 403 => return Err("Brave Search rejected the configured API key."),
        429 => return Err("Brave Search reached its rate or quota limit."),
        _ if !response.status().is_success() => {
            return Err("Brave Search failed to return results.")
        }
        _ => {}
    }
    let body = read_body(response).await?;
    let value =
        serde_json::from_slice(&body).map_err(|_| "Brave Search returned an invalid response.")?;
    let results = search_results(&value);
    Ok(search_response(query, results, "brave"))
}

fn page_excerpt<'a>(text: &'a str, focus: Option<&str>) -> (&'a str, bool, bool) {
    let matched = focus
        .map(str::trim)
        .filter(|term| !term.is_empty())
        .and_then(|term| text.to_ascii_lowercase().find(&term.to_ascii_lowercase()));
    let start = matched
        .map(|index| text.floor_char_boundary(index.saturating_sub(1000)))
        .unwrap_or(0);
    let end = text.floor_char_boundary((start + MAX_PAGE_BYTES).min(text.len()));
    (
        &text[start..end],
        start != 0 || end != text.len(),
        matched.is_some(),
    )
}

fn requires_browser_verification(source: &str) -> bool {
    let document = Html::parse_document(source);
    let selector = Selector::parse("#challenge-form, #challenge-stage, .anomaly-modal")
        .expect("static challenge selector");
    document.select(&selector).next().is_some()
}

fn content_root(document: &Html) -> ElementRef<'_> {
    for pattern in ["main", "article", "body"] {
        let selector = Selector::parse(pattern).expect("static content selector");
        if let Some(element) = document.select(&selector).next() {
            return element;
        }
    }
    document.root_element()
}

fn heading_level(element: ElementRef<'_>) -> Option<u8> {
    match element.value().name() {
        "h1" => Some(1),
        "h2" => Some(2),
        "h3" => Some(3),
        _ => None,
    }
}

fn page_structure(source: &str) -> Vec<(String, u8, String)> {
    let document = Html::parse_document(source);
    let headings = Selector::parse("h1, h2, h3").expect("static heading selector");
    content_root(&document)
        .select(&headings)
        .take(60)
        .enumerate()
        .map(|(index, heading)| {
            let label = compact_text(heading.text(), 180).0;
            let level = heading_level(heading).expect("only headings are selected");
            (format!("{index}:{label}"), level, label)
        })
        .collect()
}

fn document_excerpt(source: &str, section: &str) -> Result<(String, bool), &'static str> {
    let document = Html::parse_document(source);
    let root = content_root(&document);
    let mut ordinal = 0;
    let mut selected = None;
    let mut parts = Vec::new();
    for node in root.descendants() {
        if let Some((element, level)) = ElementRef::wrap(node)
            .and_then(|element| heading_level(element).map(|level| (element, level)))
        {
            if selected.is_some_and(|(_, selected_level)| level <= selected_level) {
                break;
            }
            let label = compact_text(element.text(), 180).0;
            if selected.is_none() && format!("{ordinal}:{label}") == section {
                selected = Some((element.id(), level));
            }
            ordinal += 1;
        }
        if let (Some((heading, _)), Some(text)) = (selected, node.value().as_text()) {
            let skip = node.ancestors().any(|parent| {
                parent.id() == heading
                    || parent.value().as_element().is_some_and(|element| {
                        matches!(
                            element.name(),
                            "nav"
                                | "footer"
                                | "aside"
                                | "script"
                                | "style"
                                | "noscript"
                                | "svg"
                                | "template"
                        ) || element.attr("hidden").is_some()
                            || element.attr("aria-hidden") == Some("true")
                    })
            });
            if !skip {
                parts.push(&**text);
            }
        }
    }
    if selected.is_none() {
        return Err("The requested section was not found.");
    }
    let (text, truncated) = compact_text(parts.into_iter(), MAX_PAGE_BYTES);
    if text.is_empty() {
        return Err("The page does not contain readable text.");
    }
    Ok((text, truncated))
}

fn article_links(source: &str, base: &Url) -> Vec<Value> {
    let document = Html::parse_document(source);
    let article =
        Selector::parse("meta[property='og:type'][content='article'], [itemtype$='NewsArticle']")
            .unwrap();
    let cards = Selector::parse("article").unwrap();
    if base.path() != "/"
        && (document.select(&article).next().is_some() || document.select(&cards).nth(1).is_none())
    {
        return Vec::new();
    }
    let links = Selector::parse("article h2 a[href], article h3 a[href], main h2 a[href], main h3 a[href], article a[href] h2, article a[href] h3").unwrap();
    let mut seen = HashSet::new();
    document
        .select(&links)
        .filter_map(|heading| {
            let anchor = if heading.value().name() == "a" {
                heading
            } else {
                heading
                    .ancestors()
                    .filter_map(ElementRef::wrap)
                    .find(|el| el.value().name() == "a")?
            };
            let target = base.join(anchor.attr("href")?).ok()?;
            let target = public_url(target.as_str()).ok()?;
            let title = compact_text(heading.text(), 200).0;
            if title.split_whitespace().count() < 4
                || target.origin() != base.origin()
                || target.path() == base.path()
                || !seen.insert(target.clone())
            {
                return None;
            }
            Some(json!({"title": title, "url": target.as_str()}))
        })
        .take(6)
        .collect()
}

async fn fetch_page(
    value: &str,
    focus: Option<&str>,
    section: Option<&str>,
    inspect: bool,
) -> WebResult {
    let (url, response) = public_get(value).await?;
    let mime = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    if !matches!(
        mime.as_str(),
        "text/html" | "application/xhtml+xml" | "text/plain" | "text/markdown"
    ) {
        return Err("Only HTML, plain text, and Markdown pages are supported.");
    }
    let body = read_body(response).await?;
    let raw = String::from_utf8_lossy(&body);
    let (title, text, truncated) = if mime.contains("html") {
        if requires_browser_verification(&raw) {
            return Err("The website denied access.");
        }
        extract_page(&raw)
    } else {
        let (text, truncated) =
            compact_text(std::iter::once(raw.as_ref()), MAX_EXTRACTED_BYTES);
        (String::new(), text, truncated)
    };
    if text.is_empty() {
        return Err("The page does not contain readable text.");
    }
    let title = if title.is_empty() {
        url.host_str().unwrap_or_default().to_owned()
    } else {
        title
    };
    let articles = if mime.contains("html") && section.is_none() {
        article_links(&raw, &url)
    } else {
        Vec::new()
    };
    let mut summary = format!("{title}\n{url}");
    for article in &articles {
        if let (Some(label), Some(link)) = (article["title"].as_str(), article["url"].as_str())
        {
            summary.push_str(&format!("\n\n{label}\n{link}"));
        }
    }
    if inspect {
        let headings = if mime.contains("html") {
            page_structure(&raw)
        } else {
            Vec::new()
        };
        let headings = headings
            .iter()
            .take(if articles.is_empty() { 60 } else { 6 })
            .map(|(id, level, title)| json!({"id":id,"level":level,"title":title}))
            .collect::<Vec<_>>();
        return Ok((
            json!({"status":"succeeded","stage":"inspect","code":"OK","httpStatus":200,
            "title":title,"url":url.as_str(),"headings":headings,"articles":articles}),
            summary,
        ));
    }
    let (excerpt, excerpt_truncated, focus_matched) = match section {
        Some(id) => {
            let (text, truncated) = document_excerpt(&raw, id)?;
            (text, truncated, false)
        }
        None => {
            let (text, truncated, matched) = page_excerpt(&text, focus);
            (text.to_owned(), truncated, matched)
        }
    };
    Ok((
        json!({
            "status":"succeeded","stage":"read","code":"OK","httpStatus":200,
            "title":title,"url":url.as_str(),"text":excerpt,"sectionId":section,"articles":articles,
            "truncated":truncated || excerpt_truncated,"focusMatched":focus_matched,
        }),
        summary,
    ))
}

// Revalidate and pin the destination at every redirect, including browser resources.
async fn public_get(value: &str) -> Result<(Url,Response), &'static str> {
    get_checked(public_url(value)?,false).await
}
async fn public_get_same_origin(value:&Url) -> Result<(Url,Response), &'static str> {
    get_checked(value.clone(),true).await
}
async fn get_checked(mut url:Url,same_origin:bool)->Result<(Url,Response), &'static str>{
    for _ in 0..4 {
        let host = url.domain().ok_or("A public hostname is required.")?;
        let addresses = tokio::time::timeout(DNS_TIMEOUT, tokio::net::lookup_host((host, 443)))
            .await
            .map_err(|_| DNS_TIMEOUT_ERROR)?
            .map_err(|_| "Could not resolve the web page hostname.")?
            .collect::<Vec<_>>();
        if addresses.is_empty()
            || addresses
                .iter()
                .any(|address| !public_address(address.ip()))
        {
            return Err("The page does not resolve exclusively to public addresses.");
        }
        let response = client()
            .resolve_to_addrs(host, &addresses)
            .build()
            .map_err(|_| "Could not initialize the page reader.")?
            .get(url.clone())
            .send()
            .await
            .map_err(request_error)?;
        if response.status().is_redirection() {
            let target = response
                .headers()
                .get(header::LOCATION)
                .and_then(|value| value.to_str().ok())
                .ok_or("The web redirect does not have a valid location.")?;
            let target = url
                .join(target)
                .map_err(|_| "The web redirect has an invalid location.")?;
            if same_origin && target.origin()!=url.origin(){return Err("The website denied access.");}
            url = public_url(target.as_str())?;
            continue;
        }
        match response.status().as_u16() {
            401 | 403 => return Err("The website denied access."),
            404 | 410 => return Err("The web page was not found."),
            429 => return Err("Search rate limited the request."),
            _ if !response.status().is_success() => {
                return Err("The page did not return readable content.")
            }
            _ => {}
        }
        return Ok((url,response));
    }
    Err("The web page redirected too many times.")
}

pub(super) async fn execute(
    name: &str,
    input: &str,
    focus: Option<&str>,
    section: Option<&str>,
    source: Option<&str>,
) -> WebResult {
    let operation = async {
        if name == "web_search" {
            let query = input.trim();
            if query.is_empty()
                || query.chars().count() > 600
                || query.split_whitespace().count() > 75
            {
                return Err(
                    "Use a web search query between 1 and 600 characters and at most 75 words.",
                );
            }
            if source == Some("wikipedia") {
                return encyclopedia_search(query).await;
            }
            match std::env::var("BRAVE_SEARCH_API_KEY")
                .ok()
                .filter(|key| !key.trim().is_empty())
            {
                Some(key) => search(query, &key).await,
                None => public_search(query).await,
            }
        } else if name == "web_api" {
            structured::read(input).await
        } else if name == "web_browser" {
            browser::render(input).await
        } else {
            retry_body(|| fetch_page(input, focus, section, name == "web_inspect")).await
        }
    };
    tokio::time::timeout(OPERATION_TIMEOUT, operation)
        .await
        .map_err(|_| OPERATION_TIMEOUT_ERROR)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    #[ignore = "requires public HTTPS access"]
    async fn reads_public_html_over_https() {
        let url = "https://www.iana.org/help/example-domains";
        let (page, summary) = fetch_page(url, Some("example.com"), None, false)
            .await
            .unwrap();
        assert_eq!(page["status"], "succeeded");
        assert_eq!(page["url"], url);
        assert_eq!(page["focusMatched"], true);
        assert!(page["text"].as_str().unwrap().contains("documentation"));
        assert!(summary.contains(url));
    }

    #[tokio::test]
    #[ignore = "requires access to the public Wikimedia API"]
    async fn searches_without_a_private_api_key() {
        let (result, _) = encyclopedia_search("Rust programming language")
            .await
            .unwrap();
        assert_eq!(result["provider"], "wikipedia");
        assert!(result["results"]
            .as_array()
            .unwrap()
            .iter()
            .any(|item| item["title"].as_str().unwrap_or_default().contains("Rust")));
    }

    #[tokio::test]
    async fn retries_only_a_body_timeout_and_only_once() {
        let mut count = 0;
        let recovered = retry_body(|| {
            count += 1;
            std::future::ready(if count == 1 {
                Err(BODY_TIMEOUT_ERROR)
            } else {
                Ok("page")
            })
        })
        .await;
        assert_eq!(recovered, Ok("page"));
        assert_eq!(count, 2);

        count = 0;
        let stopped = retry_body(|| {
            count += 1;
            std::future::ready(Err::<(), _>(CONNECT_TIMEOUT_ERROR))
        })
        .await;
        assert_eq!(stopped, Err(CONNECT_TIMEOUT_ERROR));
        assert_eq!(count, 1);

        let exhausted = retry_body(|| std::future::ready(Err::<(), _>(BODY_TIMEOUT_ERROR))).await;
        assert_eq!(exhausted, Err(BODY_RETRY_TIMEOUT_ERROR));
        assert_eq!(
            error_details(BODY_RETRY_TIMEOUT_ERROR),
            (504, "WEB_TIMEOUT")
        );
        assert_eq!(failure_phase(BODY_RETRY_TIMEOUT_ERROR), "body");
        assert_eq!(failure_phase(DNS_TIMEOUT_ERROR), "dns");
        assert_eq!(failure_phase(RESPONSE_TIMEOUT_ERROR), "response");
    }

    #[test]
    fn public_search_detects_challenges_and_normalizes_results() {
        let blocked = html_results("<form id='challenge-form'></form>").unwrap_err();
        assert_eq!(error_details(blocked), (403, "SEARCH_BLOCKED"));
        let results = html_results(r#"<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fvite.dev%2Fguide%2Fassets.html">Vite Docs</a><div class="result__snippet">Static assets</div></div>"#).unwrap();
        assert_eq!(
            results,
            vec![
                json!({"title":"Vite Docs","url":"https://vite.dev/guide/assets.html","snippet":"Static assets"})
            ]
        );
        assert_eq!(
            error_details("The requested section was not found."),
            (422, "SECTION_NOT_FOUND")
        );
        assert_eq!(
            error_details("Enter a valid public HTTPS URL."),
            (400, "INVALID_INPUT")
        );
    }

    #[test]
    fn heading_ids_read_only_the_selected_section_and_its_children() {
        let html = "<article><main><h1>Docs</h1><p>Intro uses Assets</p><h2>Assets</h2><p>Use public</p><h3>Examples</h3><p>Logo SVG</p><h2>Other</h2><p>Skip this</p></main></article>";
        let headings = page_structure(html);
        assert_eq!(headings[1], ("1:Assets".into(), 2, "Assets".into()));
        let (text, truncated) = document_excerpt(html, &headings[1].0).unwrap();
        assert_eq!(text, "Use public Examples Logo SVG");
        assert!(!truncated);
        assert!(document_excerpt(html, "1:Changed").is_err());
    }

    #[test]
    fn blocks_local_destinations_and_special_use_addresses() {
        for url in [
            "http://example.org",
            "https://localhost",
            "https://127.0.0.1",
            "https://user@example.org",
            "https://example.org:8080",
        ] {
            assert!(public_url(url).is_err(), "{url}");
        }
        for address in [
            "::1",
            "fc00::1",
            "fe80::1",
            "::ffff:127.0.0.1",
            "2002:7f00:1::",
            "100.64.0.1",
            "169.254.169.254",
            "192.168.0.1",
        ] {
            assert!(!public_address(address.parse().unwrap()), "{address}");
        }
        assert!(public_address("1.1.1.1".parse().unwrap()));
        assert!(public_address("2606:4700::1111".parse().unwrap()));
    }

    #[test]
    fn excerpt_centers_a_relevant_match_past_the_default_window() {
        let source = format!(
            "{} relevant heading {}",
            "đ ".repeat(5000),
            "rest ".repeat(6000)
        );
        let (excerpt, truncated, matched) = page_excerpt(&source, Some("Relevant heading"));
        assert!(matched && truncated);
        assert!(excerpt.contains("relevant heading"));
        assert!(excerpt.len() <= MAX_PAGE_BYTES);
    }

    #[test]
    fn extracts_relevant_text_and_deduplicates_search_sources() {
        let (title, text, truncated) = extract_page("<title>Docs</title><nav>Nav</nav><main>Hello <script>secret</script><p>world</p></main>");
        assert_eq!(
            (title.as_str(), text.as_str(), truncated),
            ("Docs", "Hello world", false)
        );
        let result = search_results(&json!({"web":{"results":[
            {"url":"https://example.org/docs#one","title":"<strong>Docs</strong>","description":"Hello"},
            {"url":"https://example.org/docs#two","title":"Duplicate"},
            {"url":"http://example.org/docs","title":"HTTP"},
        ]}}));
        assert_eq!(
            result,
            vec![json!({"url":"https://example.org/docs","title":"Docs","snippet":"Hello"})]
        );
    }
}

#[cfg(test)]
#[tokio::test]
#[ignore = "live Vietnamese news site"]
async fn vneconomy_home_has_readable_text_and_article_links() {
    let (page, _) = fetch_page("https://vneconomy.vn/", None, None, false)
        .await
        .unwrap();
    println!(
        "title={} body bytes={} articles={}",
        page["title"],
        page["text"].as_str().unwrap().len(),
        page["articles"].as_array().map_or(0, Vec::len)
    );
    assert_ne!(page["title"], "vneconomy.vn");
    assert!(!page["text"].as_str().unwrap().contains('\u{fffd}'));
    assert!(page["articles"].as_array().is_some_and(|a| !a.is_empty()));
}

#[cfg(test)]
#[test]
fn compressed_pages_are_decoded_and_bounded_before_parsing() {
    use std::io::Write;
    let gzip = |data: &[u8]| {
        let mut encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        encoder.write_all(data).unwrap();
        encoder.finish().unwrap()
    };
    let html = "<title>Tin kinh tế</title><main><p>Văn bản tiếng Việt</p></main>";
    for encoding in ["gzip", "GZip", ""] {
        let raw = decode_body(gzip(html.as_bytes()), encoding).unwrap();
        let (title, text, _) = extract_page(std::str::from_utf8(&raw).unwrap());
        assert_eq!(title, "Tin kinh tế");
        assert_eq!(text, "Văn bản tiếng Việt");
    }
    assert!(decode_body(vec![1, 2, 3], "gzip").is_err());
    assert!(decode_body(vec![1, 2, 3], "br").is_err());
    assert_eq!(
        decode_body(gzip(&vec![0; MAX_BODY_BYTES + 1]), "gzip").unwrap_err(),
        "The web response exceeds the size limit."
    );
}

#[cfg(test)]
#[test]
fn article_links_are_unique_public_and_same_origin() {
    let html = r#"<main><h2><a href="/story#one">Bản tin kinh tế hôm nay</a></h2>
        <h3><a href="/story">Một tiêu đề khác</a></h3>
        <h3><a href="https://unrelated.example/story">A third party story</a></h3>
        <h3><a href="http://localhost/">A private service address</a></h3></main>"#;
    let links = article_links(html, &public_url("https://example.org/").unwrap());
    assert_eq!(
        links,
        vec![json!({"title":"Bản tin kinh tế hôm nay","url":"https://example.org/story"})]
    );
}

#[cfg(test)]
#[tokio::test]
#[ignore = "live Vietnamese news category and article"]
async fn vnexpress_category_leads_to_readable_article() {
    let (index, _) = fetch_page(
        "https://vnexpress.net/chu-de/kinh-te-viet-nam-6493",
        None,
        None,
        true,
    )
    .await
    .unwrap();
    let link = index["articles"][0]["url"].as_str().unwrap();
    let (page, _) = fetch_page(link, None, None, false).await.unwrap();
    println!(
        "{}: {} bytes",
        page["title"],
        page["text"].as_str().unwrap().len()
    );
    assert!(page["articles"].as_array().unwrap().is_empty());
    assert!(page["text"].as_str().unwrap().chars().count() > 200);
}

#[cfg(test)]
#[test]
fn challenge_preserves_provider_status_and_prior_sources() {
    let mut state = SearchState::default();
    let result = search_response("Hà Nội", vec![json!({"title":"A","url":"https://example.org/a"})], "duckduckgo");
    state.remember(&result.0);
    let problem = parse_search_html(202, "<form id='challenge-form'></form>").unwrap_err();
    assert_eq!(error_details(problem), (403, "SEARCH_BLOCKED"));
    let mut error = json!({});
    state.block(problem, &mut error);
    assert_eq!(error["providerHttpStatus"], 202);
    assert_eq!(error["previousUrls"][0], "https://example.org/a");
    assert_eq!(state.skipped(None), Some(problem));
    assert_eq!(state.skipped(Some("web")), Some(problem));
    assert_eq!(state.skipped(Some("wikipedia")), None);
    assert_eq!(SearchState::default().skipped(None), None);
    assert!(parse_search_html(200, "<div id='captcha-footer'></div><div class='result'><a class='result__a' href='https://example.org'>A</a></div>").is_ok());
}

#[cfg(test)]
mod structured_tests {
    use super::*;
    #[test]
    fn structured_tools_are_web_tools() {
        for name in ["web_api", "web_browser"] { assert!(is_tool(name)); }
    }

    #[tokio::test]
    async fn reject_private_structured_requests() {
        for name in ["web_api","web_browser"] {
            for url in ["http://localhost/", "https://127.0.0.1/", "file:///etc/hosts", "https://user@example.org/"] {
                assert!(execute(name,url,None,None,None).await.is_err());
            }
        }
    }

    #[test]
    fn parse_quotes_and_feeds() {
        let url = public_url("https://example.org/source").unwrap();
        let parse = |body:&str| structured::parse(&url,body);
        assert_eq!(parse(r#"{"amount":"104.23"}"#).unwrap().1["amount"],"104.23");
        let (kind,items) = parse(r#"<rss version="2.0"><channel><item><title>A &amp; B</title><link>https://example.org/article</link><pubDate>today</pubDate><description><![CDATA[<p>News</p>]]></description></item></channel></rss>"#).unwrap();
        assert_eq!(kind,"rss");
        assert_eq!(items[0]["title"],"A & B");
        assert_eq!(items[0]["published"],"today");
        assert_eq!(items[0]["summary"],"News");
        let (kind,items) = parse(r#"<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Bitcoin</title><link href="/spot"/><updated>now</updated></entry></feed>"#).unwrap();
        assert_eq!(kind,"atom");
        assert_eq!(items[0]["url"],"https://example.org/spot");
        assert!(parse("<html>Access denied</html>").is_err());
        assert!(parse("<!DOCTYPE rss><rss/>").is_err());
        assert!(parse("<rss><item>").is_err());
    }
}

#[tokio::test]
#[ignore = "requires public HTTPS and Chrome"]
async fn live_web_readers() {
    let (rss,_) = execute("web_api","https://feeds.bbci.co.uk/news/business/rss.xml",None,None,None).await.unwrap();
    assert_eq!(rss["format"],"rss");
    assert!(rss["data"][0]["title"].is_string());
    println!("RSS: {} entries",rss["data"].as_array().unwrap().len());
    let (page,_)=execute("web_browser","https://example.org/",None,None,None).await.unwrap();
    assert_eq!(page["title"],"Example Domain");
    assert!(page["text"].as_str().unwrap().contains("documentation examples"));
    println!("Rendered: {}",page["title"]);
}
