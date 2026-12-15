//! Native-only filesystem capabilities. Callers serialize access through a Mutex.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    os::unix::{
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawFd,
    },
    path::{Component, Path, PathBuf},
    process::Command,
};
use uuid::Uuid;
#[path = "workspace_entries.rs"]
mod workspace_entries;
const MAX_BYTES: usize = 1024 * 1024;
const MAX_LINES: usize = 20_000;
const MAX_IMAGE_BYTES: usize = 10 * MAX_BYTES;
pub(super) fn can_preview_source(text: &str) -> bool {
    text.len() <= MAX_BYTES && split_lines(text).0.len() <= MAX_LINES
}
type Result<T> = std::result::Result<T, String>;
#[derive(Default)]
pub struct FileAccess {
    workspaces: HashMap<String, PathBuf>,
    files: HashMap<String, PathBuf>,
}
fn io(error: std::io::Error) -> String {
    error.to_string()
}
fn within(root: &Path, path: &Path) -> bool {
    path != root && path.starts_with(root)
}
fn safe_relative(value: &str, allow_empty: bool) -> bool {
    (allow_empty || !value.is_empty())
        && !value.contains('\\')
        && !value.contains(':')
        && !Path::new(value).is_absolute()
        && Path::new(value)
            .components()
            .all(|part| matches!(part, Component::Normal(_) | Component::CurDir))
}
fn descriptor_path(file: &File) -> Result<PathBuf> {
    fs::canonicalize(format!("/proc/self/fd/{}", file.as_raw_fd())).map_err(io)
}
fn open_checked(path: &Path, root: Option<&Path>, directory: bool, writable: bool) -> Result<File> {
    let flags = libc::O_NOFOLLOW | libc::O_NONBLOCK | if directory { libc::O_DIRECTORY } else { 0 };
    let file = OpenOptions::new()
        .read(true)
        .write(writable)
        .custom_flags(flags)
        .open(path)
        .map_err(io)?;
    let actual = descriptor_path(&file)?;
    if actual != path || root.is_some_and(|r| actual != r && !within(r, &actual)) {
        return Err("The file is outside the selected location.".into());
    }
    let meta = file.metadata().map_err(io)?;
    if directory {
        if !meta.is_dir() {
            return Err("Choose a folder.".into());
        }
    } else if !meta.is_file() {
        return Err("Only regular files can be previewed.".into());
    }
    Ok(file)
}
fn mime(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "avif" => Some("image/avif"),
        "ico" => Some("image/x-icon"),
        "bmp" => Some("image/bmp"),
        "svg" => Some("image/svg+xml"),
        _ => None,
    }
}
fn version(bytes: &[u8], meta: &fs::Metadata) -> String {
    let mut hash = Sha256::new();
    hash.update(bytes);
    hash.update(format!("{}:{}", meta.dev(), meta.ino()));
    format!("{:x}", hash.finalize())
}
fn split_lines(text: &str) -> (Vec<&str>, Vec<&str>) {
    let mut parts = Vec::new();
    let mut endings = Vec::new();
    let bytes = text.as_bytes();
    let mut start = 0;
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\r' || bytes[i] == b'\n' {
            parts.push(&text[start..i]);
            let end = if bytes[i] == b'\r' && bytes.get(i + 1) == Some(&b'\n') {
                i + 2
            } else {
                i + 1
            };
            endings.push(&text[i..end]);
            i = end;
            start = end;
        } else {
            i += 1;
        }
    }
    parts.push(&text[start..]);
    (parts, endings)
}
fn decode(bytes: &[u8], meta: &fs::Metadata) -> Result<Value> {
    let (encoding, bom, content) =
        if bytes.starts_with(&[255, 254]) || bytes.starts_with(&[254, 255]) {
            if bytes.len() % 2 != 0 {
                return Err("This file is not supported UTF-8 or UTF-16 text.".into());
            }
            let little = bytes[0] == 255;
            let units: Vec<u16> = bytes[2..]
                .chunks_exact(2)
                .map(|b| {
                    if little {
                        u16::from_le_bytes([b[0], b[1]])
                    } else {
                        u16::from_be_bytes([b[0], b[1]])
                    }
                })
                .collect();
            (
                if little { "utf-16le" } else { "utf-16be" },
                true,
                String::from_utf16(&units)
                    .map_err(|_| "This file is not supported UTF-8 or UTF-16 text.".to_string())?,
            )
        } else {
            let bom = bytes.starts_with(&[239, 187, 191]);
            (
                "utf-8",
                bom,
                std::str::from_utf8(if bom { &bytes[3..] } else { bytes })
                    .map_err(|_| "This file is not supported UTF-8 or UTF-16 text.".to_string())?
                    .to_owned(),
            )
        };
    if content.contains('\0') {
        return Err("Binary files cannot be shown as code.".into());
    }
    if split_lines(&content).0.len() > MAX_LINES {
        return Err("This file has too many lines to preview.".into());
    }
    Ok(
        json!({"content":content,"encoding":encoding,"size":bytes.len(),"bom":bom,"version":version(bytes,meta)}),
    )
}
fn preserve_newlines(original: &str, draft: &str) -> String {
    let (old, endings) = split_lines(original);
    let (new, _) = split_lines(draft);
    let mut prefix = 0;
    let mut suffix = 0;
    while prefix < old.len().min(new.len()) && old[prefix] == new[prefix] {
        prefix += 1;
    }
    while suffix < old.len() - prefix
        && suffix < new.len() - prefix
        && old[old.len() - 1 - suffix] == new[new.len() - 1 - suffix]
    {
        suffix += 1;
    }
    let mut result = String::new();
    for (i, line) in new.iter().enumerate() {
        result.push_str(line);
        if i + 1 == new.len() {
            break;
        }
        let index = if new.len() == old.len() || i < prefix {
            Some(i)
        } else if i >= new.len() - suffix {
            Some(old.len() - (new.len() - i))
        } else {
            None
        };
        result.push_str(
            index
                .and_then(|n| endings.get(n))
                .or(endings.first())
                .copied()
                .unwrap_or("\n"),
        );
    }
    result
}
impl FileAccess {
    pub fn workspace_root(&self, workspace_id: &str) -> Result<PathBuf> {
        self.workspaces
            .get(workspace_id)
            .cloned()
            .ok_or_else(|| "Choose a folder first.".into())
    }
    pub fn grant_workspace(&mut self, path: PathBuf) -> Result<Value> {
        let root = fs::canonicalize(path).map_err(io)?;
        open_checked(&root, None, true, false)?;
        let id = Uuid::new_v4().to_string();
        self.workspaces.insert(id.clone(), root.clone());
        match self.list_directory(&id, "") {
            Ok(mut list) => {
                let mut entries = Vec::new();
                self.collect_workspace_entries(&id, &root, &mut vec![root.clone()], &mut list, &mut entries);
                Ok(json!({
                    "workspaceId": id,
                    "name": root.file_name().unwrap_or(root.as_os_str()).to_string_lossy(),
                    "rootPath": root,
                    "entries": entries,
                    "listingVersion": list["listingVersion"],
                }))
            }
            Err(error) => {
                self.workspaces.remove(&id);
                Err(error)
            }
        }
    }
    fn collect_workspace_entries(
        &self,
        workspace_id: &str,
        root: &Path,
        ancestors: &mut Vec<PathBuf>,
        listing: &mut Value,
        entries: &mut Vec<Value>,
    ) {
        let Some(children) = listing["entries"].as_array_mut() else {
            return;
        };
        for mut entry in children.drain(..) {
            if entry["kind"] == "directory" {
                let branch = entry["relativePath"].as_str().and_then(|relative| {
                    let path = fs::canonicalize(root.join(relative)).ok()?;
                    if ancestors.contains(&path) || !within(root, &path) {
                        return None;
                    }
                    self.list_directory(workspace_id, relative).ok().map(|listing| (path, listing))
                });
                entry["loaded"] = json!(true);
                if let Some((path, mut branch)) = branch {
                    entry["listingVersion"] = branch["listingVersion"].take();
                    ancestors.push(path);
                    entries.push(entry);
                    self.collect_workspace_entries(workspace_id, root, ancestors, &mut branch, entries);
                    ancestors.pop();
                    continue;
                }
                entry["unreadable"] = json!(true);
            }
            entries.push(entry);
        }
    }
    pub fn grant_file(&mut self, path: PathBuf) -> Result<Value> {
        let path = fs::canonicalize(path).map_err(io)?;
        open_checked(&path, None, false, false)?;
        let id = self
            .files
            .iter()
            .find(|(_, p)| **p == path)
            .map(|(id, _)| id.clone())
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        self.files.insert(id.clone(), path.clone());
        Ok(
            json!({"fileId":id,"name":path.file_name().unwrap_or_default().to_string_lossy(),"path":path}),
        )
    }
    fn resolve(&self, request: &Value) -> Result<(PathBuf, Option<PathBuf>)> {
        if request.get("workspaceId").is_none() || request["workspaceId"].is_null() {
            if let Some(id) = request["fileId"].as_str() {
                return self
                    .files
                    .get(id)
                    .cloned()
                    .map(|p| (p, None))
                    .ok_or_else(|| "Choose this file again.".into());
            }
        }
        let root = request["workspaceId"]
            .as_str()
            .and_then(|id| self.workspaces.get(id))
            .ok_or("Choose a folder first.")?;
        let relative = request["relativePath"]
            .as_str()
            .filter(|p| safe_relative(p, false))
            .ok_or("The file is outside the selected folder.")?;
        let resolved = fs::canonicalize(root.join(relative)).map_err(io)?;
        if !within(root, &resolved) {
            return Err("The file is outside the selected folder.".into());
        }
        Ok((resolved, Some(root.clone())))
    }
    pub fn list_directory(&self, workspace_id: &str, relative: &str) -> Result<Value> {
        self.list_directory_if_changed(workspace_id, relative, None)
    }

    pub fn list_directory_if_changed(&self, workspace_id: &str, relative: &str, known_version: Option<&str>) -> Result<Value> {
        let root = self
            .workspaces
            .get(workspace_id)
            .ok_or("Choose a folder first.")?;
        if !safe_relative(relative, true) {
            return Err("The folder is outside the selected folder.".into());
        }
        let path = fs::canonicalize(root.join(relative)).map_err(io)?;
        if path != *root && !within(root, &path) {
            return Err("The folder is outside the selected folder.".into());
        }
        let directory = open_checked(&path, Some(root), true, false)?;
        let metadata = directory.metadata().map_err(io)?;
        let listing_version = format!("{}:{}:{}:{}:{}:{}", metadata.dev(), metadata.ino(),
            metadata.mtime(), metadata.mtime_nsec(), metadata.ctime(), metadata.ctime_nsec());
        if known_version == Some(listing_version.as_str()) {
            return Ok(json!({"unchanged":true,"listingVersion":listing_version}));
        }
        let anchored = PathBuf::from(format!("/proc/self/fd/{}", directory.as_raw_fd()));
        let mut entries = Vec::new();
        for child in fs::read_dir(&anchored).map_err(io)? {
            let child = child.map_err(io)?;
            let name = child.file_name();
            let Some(name) = name.to_str() else { continue };
            if name.contains('\\') || name.contains(':') {
                continue;
            }
            let joined = path.join(name);
            let canonical = match fs::canonicalize(&joined) {
                Ok(c) if within(root, &c) => c,
                _ => continue,
            };
            let meta = match fs::metadata(&canonical) {
                Ok(m) => m,
                Err(_) => continue,
            };
            if !meta.is_dir() && !meta.is_file() {
                continue;
            }
            let rel = if relative.is_empty() {
                name.to_owned()
            } else {
                format!("{relative}/{name}")
            };
            let mut entry =
                json!({"relativePath":rel,"kind":if meta.is_dir(){"directory"}else{"file"}});
            if meta.is_dir() {
                entry["loaded"] = json!(false);
            }
            if meta.is_dir() && open_checked(&canonical, Some(root), true, false).is_err() {
                entry["readError"] = json!("Permission denied.");
            }
            entries.push(entry);
        }
        entries.sort_by(|a, b| a["relativePath"].as_str().cmp(&b["relativePath"].as_str()));
        Ok(json!({"entries":entries,"relativePath":relative,"workspaceId":workspace_id,"listingVersion":listing_version}))
    }
    pub fn read(&self, request: Value) -> Result<Value> {
        let (path, root) = self.resolve(&request)?;
        let file = open_checked(&path, root.as_deref(), false, false)?;
        Self::read_handle(&file, &path)
    }
    fn read_handle(file: &File, path: &Path) -> Result<Value> {
        let meta = file.metadata().map_err(io)?;
        let mime = mime(path);
        let raster = mime.is_some_and(|m| m != "image/svg+xml");
        let limit = if raster { MAX_IMAGE_BYTES } else { MAX_BYTES };
        if meta.len() > limit as u64 {
            return Err("This file is too large to preview.".into());
        }
        let mut bytes = Vec::new();
        let reader = file;
        reader
            .take(limit as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(io)?;
        if bytes.len() > limit {
            return Err("This file is too large to preview.".into());
        }
        let mut result = if raster {
            json!({"content":"","encoding":"","size":bytes.len(),"version":version(&bytes,&meta)})
        } else {
            decode(&bytes, &meta)?
        };
        if let Some(mime) = mime {
            result["image"] = json!({"mime":mime,"dataUrl":format!("data:{mime};base64,{}",STANDARD.encode(&bytes))});
        }
        Ok(result)
    }
    pub fn write(&mut self, request: Value) -> Result<Value> {
        let draft = request["content"]
            .as_str()
            .filter(|s| !s.contains('\0'))
            .ok_or("Reload this file before saving.")?;
        let expected = request["expectedVersion"]
            .as_str()
            .ok_or("Reload this file before saving.")?;
        if draft.len() > MAX_BYTES {
            return Err("This file is too large to save.".into());
        }
        let (path, root) = self.resolve(&request)?;
        let original_file = open_checked(&path, root.as_deref(), false, true)?;
        let meta = original_file.metadata().map_err(io)?;
        if meta.mode() & 0o222 == 0 {
            return Err("This file is not writable.".into());
        }
        if meta.nlink() > 1 {
            return Err(
                "Saving hard-linked files is not supported; the original links have been kept."
                    .into(),
            );
        }
        let original = Self::read_handle(&original_file, &path)?;
        if original.get("image").is_some() && original["image"]["mime"] != "image/svg+xml" {
            return Err("Raster images cannot be edited as text.".into());
        }
        if original["version"] != expected {
            return Err("File changed on disk. Reload before saving.".into());
        }
        let content = preserve_newlines(original["content"].as_str().unwrap_or_default(), draft);
        if split_lines(&content).0.len() > MAX_LINES {
            return Err("This file has too many lines to save.".into());
        }
        let encoding = original["encoding"].as_str().unwrap_or("utf-8");
        let mut bytes = Vec::new();
        if encoding.starts_with("utf-16") {
            let little = encoding == "utf-16le";
            bytes.extend_from_slice(if little { &[255, 254] } else { &[254, 255] });
            for unit in content.encode_utf16() {
                bytes.extend_from_slice(&if little {
                    unit.to_le_bytes()
                } else {
                    unit.to_be_bytes()
                });
            }
        } else {
            if original["bom"] == true {
                bytes.extend_from_slice(&[239, 187, 191]);
            }
            bytes.extend_from_slice(content.as_bytes());
        }
        if bytes.len() > MAX_BYTES {
            return Err("This file is too large to save.".into());
        }
        let parent = path.parent().ok_or("Invalid file location.")?;
        let directory = open_checked(parent, root.as_deref(), true, false)?;
        let anchored = PathBuf::from(format!("/proc/self/fd/{}", directory.as_raw_fd()));
        let temp_path = anchored.join(format!(".agent-harness-{}.tmp", Uuid::new_v4()));
        let cleanup = TempFile(temp_path.clone());
        let mut temp = OpenOptions::new()
            .write(true)
            .read(true)
            .create_new(true)
            .mode(0o600)
            .custom_flags(libc::O_NOFOLLOW)
            .open(&temp_path)
            .map_err(io)?;
        temp.write_all(&bytes).map_err(io)?;
        let pid = std::process::id();
        let status = Command::new("/usr/bin/cp")
            .args(["--attributes-only", "--preserve=mode,ownership,xattr", "--"])
            .arg(format!("/proc/{pid}/fd/{}", original_file.as_raw_fd()))
            .arg(format!("/proc/{pid}/fd/{}", temp.as_raw_fd()))
            .output()
            .map_err(io)?;
        if !status.status.success() {
            return Err(format!(
                "Unable to preserve file attributes: {}",
                String::from_utf8_lossy(&status.stderr)
            ));
        }
        temp.sync_all().map_err(io)?;
        let current = self.read(request.clone())?;
        let current_meta = fs::metadata(&path).map_err(io)?;
        if current["version"] != expected
            || current_meta.nlink() > 1
            || fs::canonicalize(&path).map_err(io)? != path
            || descriptor_path(&directory)? != parent
        {
            return Err("File changed on disk. Reload before saving.".into());
        }
        let result = decode(&bytes, &temp.metadata().map_err(io)?)?;
        fs::rename(
            &temp_path,
            anchored.join(path.file_name().ok_or("Invalid file name.")?),
        )
        .map_err(io)?;
        drop(cleanup);
        directory.sync_all().map_err(io)?;
        Ok(result)
    }
}
struct TempFile(PathBuf);
impl Drop for TempFile {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}
#[cfg(test)]
#[path = "files_tests.rs"]
mod tests;
