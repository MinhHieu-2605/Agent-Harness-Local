// One disposable Chrome profile per read. The renderer has no direct web access.
// Only the host supplies validated, bounded HTTPS GET responses through the CDP pipe.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    os::{fd::AsRawFd, unix::fs::DirBuilderExt},
    path::PathBuf,
    process::Stdio,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    net::UnixStream,
    process::Command,
};

struct Profile(PathBuf);
impl Drop for Profile {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

struct Pipe {
    stream: BufReader<UnixStream>,
    session: String,
    id: u32,
}
impl Pipe {
    async fn send(&mut self, method: &str, params: Value) -> Result<u32, &'static str> {
        self.id += 1;
        let mut cmd = json!({"id":self.id,"method":method,"params":params});
        if !self.session.is_empty() {
            cmd["sessionId"] = json!(self.session);
        }
        let mut buf = serde_json::to_vec(&cmd).map_err(|_| FAILED)?;
        buf.push(0);
        self.stream
            .get_mut()
            .write_all(&buf)
            .await
            .map_err(|_| FAILED)?;
        Ok(self.id)
    }
    async fn receive(&mut self) -> Result<Value, &'static str> {
        let mut line = Vec::new();
        loop {
            let part = self.stream.fill_buf().await.map_err(|_| FAILED)?;
            if part.is_empty() || line.len() + part.len() > 2 * MAX_BODY_BYTES {
                return Err(FAILED);
            }
            if let Some(i) = part.iter().position(|b| *b == 0) {
                line.extend_from_slice(&part[..i]);
                self.stream.consume(i + 1);
                return serde_json::from_slice(&line).map_err(|_| FAILED);
            }
            let n = part.len();
            line.extend_from_slice(part);
            self.stream.consume(n);
        }
    }
    async fn call(&mut self, method: &str, params: Value) -> Result<Value, &'static str> {
        let id = self.send(method, params).await?;
        loop {
            let msg = self.receive().await?;
            if msg["id"] == id {
                return msg.get("result").cloned().ok_or(FAILED);
            }
        }
    }
}

async fn resource(origin: &Url, params: &Value) -> Option<(Vec<u8>, String)> {
    if params["request"]["method"] != "GET"
        || !matches!(
            params["resourceType"].as_str()?,
            "Script" | "Stylesheet" | "XHR" | "Fetch"
        )
    {
        return None;
    }
    let target = public_url(params["request"]["url"].as_str()?).ok()?;
    if target.origin() != origin.origin() {
        return None;
    }
    let (final_url, response) = public_get_same_origin(&target).await.ok()?;
    if final_url.origin() != origin.origin() {
        return None;
    }
    let mime = response
        .headers()
        .get(header::CONTENT_TYPE)?
        .to_str()
        .ok()?
        .to_owned();
    Some((read_body(response).await.ok()?, mime))
}

pub(super) async fn render_html(url: &Url, bytes: Vec<u8>) -> Result<Value, &'static str> {
    let binary = [
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
    ]
    .into_iter()
    .find(|p| std::path::Path::new(p).is_file())
    .ok_or(MISSING)?;
    let path = std::env::temp_dir().join(format!("apex-browser-{}", uuid::Uuid::new_v4()));
    std::fs::DirBuilder::new()
        .mode(0o700)
        .create(&path)
        .map_err(|_| FAILED)?;
    let profile = Profile(path);
    let (host, child) = std::os::unix::net::UnixStream::pair().map_err(|_| FAILED)?;
    host.set_nonblocking(true).map_err(|_| FAILED)?;
    let stream = UnixStream::from_std(host).map_err(|_| FAILED)?;
    let fd = child.as_raw_fd();
    let mut command = Command::new(binary);
    command
        .args([
            "--headless",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-background-networking",
            "--disable-extensions",
            "--disable-sync",
            "--disable-quic",
            "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
            "--proxy-server=http://127.0.0.1:0",
            "--proxy-bypass-list=<-loopback>",
            "--host-resolver-rules=MAP * ~NOTFOUND",
            "--remote-debugging-pipe",
        ])
        .arg(format!("--user-data-dir={}", profile.0.display()))
        .arg("about:blank")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    // Chrome reads FD 3 and writes FD 4. Duplicate above both before replacing either.
    unsafe {
        command.pre_exec(move || {
            let dup = libc::fcntl(fd, libc::F_DUPFD_CLOEXEC, 5);
            if dup < 0 || libc::dup2(dup, 3) < 0 || libc::dup2(dup, 4) < 0 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }
    let mut process = command.spawn().map_err(|_| MISSING)?;
    drop(child);
    let mut pipe = Pipe {
        stream: BufReader::new(stream),
        session: String::new(),
        id: 0,
    };
    let result = drive(&mut pipe, url, bytes).await;
    let _ = pipe.send("Browser.close", json!({})).await;
    drop(pipe);
    if tokio::time::timeout(Duration::from_secs(1), process.wait())
        .await
        .is_err()
    {
        let _ = process.kill().await;
    }
    result
}

async fn drive(pipe: &mut Pipe, url: &Url, bytes: Vec<u8>) -> Result<Value, &'static str> {
    let target = pipe
        .call("Target.createTarget", json!({"url":"about:blank"}))
        .await?;
    let result = pipe
        .call(
            "Target.attachToTarget",
            json!({"targetId":target["targetId"],"flatten":true}),
        )
        .await?;
    pipe.session = result["sessionId"].as_str().ok_or(FAILED)?.to_owned();
    pipe.call("Page.enable", json!({})).await?;
    pipe.call("Fetch.enable", json!({"patterns":[{"urlPattern":"*"}]}))
        .await?;
    pipe.send("Page.navigate", json!({"url":url.as_str()}))
        .await?;
    let mut document = Some(bytes);
    let mut count = 0;
    let mut remaining = 5 * MAX_BODY_BYTES;
    let mut finish = None;
    let mut evaluation = None;
    loop {
        let message = if let Some(time) = finish {
            match tokio::time::timeout_at(time, pipe.receive()).await {
                Ok(msg) => msg?,
                Err(_) => {
                    finish = None;
                    let expression = r#"(()=>{const text=document.body?.innerText||'';return {title:document.title.slice(0,200),text:text.slice(0,16000),truncated:text.length>16000,challenge:!!document.querySelector('#challenge-form,#challenge-stage,.anomaly-modal')}})()"#;
                    evaluation = Some(
                        pipe.send(
                            "Runtime.evaluate",
                            json!({"expression":expression,"returnByValue":true}),
                        )
                        .await?,
                    );
                    continue;
                }
            }
        } else {
            pipe.receive().await?
        };
        if evaluation.is_some_and(|id| message["id"] == id) {
            return message
                .pointer("/result/result/value")
                .cloned()
                .ok_or(FAILED);
        }
        let params = &message["params"];
        match message["method"].as_str() {
            Some("Page.loadEventFired")
                if document.is_none() && evaluation.is_none() && finish.is_none() =>
            {
                finish = Some(tokio::time::Instant::now() + Duration::from_secs(2));
            }
            Some("Fetch.requestPaused") => {
                count += 1;
                if count > 128 {
                    return Err(FAILED);
                }
                let id = &params["requestId"];
                let body = if params["resourceType"] == "Document"
                    && params["request"]["url"] == url.as_str()
                {
                    document
                        .take()
                        .map(|b| (b, "text/html; charset=utf-8".to_owned()))
                } else if count <= 40 && remaining > 0 {
                    resource(url, params).await
                } else {
                    None
                };
                if let Some((data, mime)) = body.filter(|(b, _)| b.len() <= remaining) {
                    remaining -= data.len();
                    pipe.send("Fetch.fulfillRequest",json!({"requestId":id,"responseCode":200,"responseHeaders":[{"name":"Content-Type","value":mime},{"name":"Content-Security-Policy","value":"default-src 'self' 'unsafe-inline' data:; connect-src 'self'; frame-src 'none'; worker-src 'none'; object-src 'none'; form-action 'none'"}],"body":STANDARD.encode(data)})).await?;
                } else {
                    pipe.send(
                        "Fetch.failRequest",
                        json!({"requestId":id,"errorReason":"BlockedByClient"}),
                    )
                    .await?;
                }
            }
            _ => {}
        }
    }
}
