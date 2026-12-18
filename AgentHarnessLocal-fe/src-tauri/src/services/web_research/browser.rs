use super::*;
pub(super) const MISSING: &str = "An isolated Chrome or Chromium browser is unavailable.";
pub(super) const FAILED: &str = "The browser could not render this page.";
#[cfg(target_os = "linux")]
mod chrome;
#[cfg(target_os = "linux")]
use chrome::render_html;

#[cfg(not(target_os = "linux"))]
async fn render_html(_: &Url, _: Vec<u8>) -> Result<Value, &'static str> {
    Err(MISSING)
}

pub(super) async fn render(input: &str) -> WebResult {
    let (url, response) = public_get(input).await?;
    let status = response.status().as_u16();
    if !response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|m| {
            m.split(';')
                .next()
                .unwrap_or("")
                .trim()
                .eq_ignore_ascii_case("text/html")
        })
    {
        return Err("Only HTML, plain text, and Markdown pages are supported.");
    }
    let bytes = read_body(response).await?;
    if requires_browser_verification(&String::from_utf8_lossy(&bytes)) {
        return Err("The website denied access.");
    }
    let dom = render_html(&url, bytes).await?;
    if dom["challenge"] == true {
        return Err("The website denied access.");
    }
    let (text, truncated) = compact_text(dom["text"].as_str().into_iter(), MAX_PAGE_BYTES);
    if text.is_empty() {
        return Err("The page does not contain readable text.");
    }
    let title = compact_text(dom["title"].as_str().into_iter(), 200).0;
    let title = if title.is_empty() {
        url.host_str().unwrap_or_default().to_owned()
    } else {
        title
    };
    let result = json!({"stage":"browser","status":"succeeded","httpStatus":status,"code":"OK","title":title,"url":url.as_str(),"text":text,"truncated":truncated||dom["truncated"]==true,"retrievedAt":chrono::Utc::now().to_rfc3339()});
    Ok((result.clone(), format!("{title}\n{url}\n\n{result}")))
}
#[tokio::test]
#[ignore = "requires installed Chromium"]
async fn renders_js_in_isolation() {
    let url = public_url("https://example.org/").unwrap();
    let result=render_html(&url,br#"<html><title>Test</title><body><main>loading</main><script>setTimeout(()=>document.querySelector('main').textContent='Rendered 42',100)</script></body></html>"#.to_vec()).await.unwrap();
    assert_eq!(result["text"], "Rendered 42");
}
