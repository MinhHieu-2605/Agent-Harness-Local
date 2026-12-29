// SFTP v3 đọc thư mục và tệp qua transport OpenSSH đang mở.
use crate::config::{SSH_FOLDER_MAX_ENTRIES, SSH_FOLDER_MAX_PAGES, SSH_FOLDER_MAX_PACKET, SSH_FOLDER_TIMEOUT, SSH_FILE_MAX_BYTES, SSH_FILE_MAX_LINES};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs::{self, DirBuilder},
    io::{self, Read, Write},
    os::unix::{fs::DirBuilderExt, process::CommandExt},
    path::{Path, PathBuf},
    process::{Command, Stdio},
};
use super::terminal::{shell_path, SshConnection};

pub struct SshSocket(PathBuf);

impl SshSocket {
    pub fn new() -> Result<Self, String> {
        let directory = Path::new("/tmp").join(format!("apex-ssh-{}", uuid::Uuid::new_v4().simple()));
        DirBuilder::new().mode(0o700).create(&directory)
            .map_err(|_| "Could not prepare SSH folder access.")?;
        Ok(Self(directory))
    }

    pub fn path(&self) -> PathBuf { self.0.join("control") }
}

impl Drop for SshSocket {
    fn drop(&mut self) {
        let _ = fs::remove_file(self.path());
        let _ = fs::remove_dir(&self.0);
    }
}

#[derive(Debug, Serialize)]
pub struct RemoteEntry {
    pub name: String,
    pub directory: bool,
}

pub fn list(socket: &Path, connection: &SshConnection, relative_path: &str) -> Result<Vec<RemoteEntry>, String> {
    if !valid_path(relative_path) { return Err("Invalid remote folder path.".into()); }
    transfer(socket, connection, |input, output| read_folder(input, output, relative_path))
}

#[derive(Serialize)]
pub struct RemoteFile {
    pub content: String,
    pub size: usize,
    pub version: String,
}

pub fn file(socket: &Path, connection: &SshConnection, path: &str) -> Result<RemoteFile, String> {
    if path.is_empty() || !valid_path(path) { return Err("Invalid remote file path.".into()); }
    transfer(socket, connection, |input, output| read_file(input, output, path))
}

pub fn save(
    socket: &Path, connection: &SshConnection, path: &str, content: &str, expected: &str,
) -> Result<RemoteFile, String> {
    if path.is_empty() || !valid_path(path) { return Err("Invalid remote file path.".into()); }
    if expected.len() != 64 || !expected.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Reload the remote file before saving.".into());
    }
    decode_text(content.as_bytes())?;
    transfer(socket, connection, |out, input| save_file(out, input, path, content, expected))
}

pub(super) fn attached_ssh_command(socket: &Path, connection: &SshConnection) -> Result<Command, String> {
    let ssh = shell_path("ssh").ok_or("OpenSSH client is not installed.")?;
    let mut command = Command::new(ssh);
    // If the pinned control socket is gone, fail instead of authenticating again.
    command.args(["-F", "/dev/null", "-o", "ControlMaster=no", "-o", "ProxyCommand=/bin/false",
        "-o", "BatchMode=yes", "-S"])
        .arg(socket)
        .args(["-p", &connection.port.to_string(), "-l", &connection.username, "-T"]);
    Ok(command)
}

fn transfer<T>(
    socket: &Path, connection: &SshConnection,
    operation: impl FnOnce(&mut std::process::ChildStdin, &mut std::process::ChildStdout) -> Result<T, String>,
) -> Result<T, String> {
    let ssh = attached_ssh_command(socket, connection)?;
    let mut child = Command::new("/usr/bin/timeout")
        .args(["--kill-after=1s", SSH_FOLDER_TIMEOUT])
        .arg(ssh.get_program())
        .args(ssh.get_args())
        .args(["-s", "--", &connection.host, "sftp"])
        .process_group(0).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_| "Could not start SSH folder access.")?;
    let mut input = child.stdin.take().expect("piped SFTP input");
    let mut output = child.stdout.take().expect("piped SFTP output");
    let result = operation(&mut input, &mut output);
    drop(input);
    drop(output);
    // Chỉ dừng nhóm tiến trình SFTP phụ, không chạm tiến trình SSH chính.
    unsafe { libc::kill(-(child.id() as i32), libc::SIGKILL); }
    let _ = child.kill();
    let _ = child.wait();
    result
}

fn valid_path(path: &str) -> bool {
    path.is_empty() || path.len() <= 4096 && path.split('/').all(valid_name)
}

fn valid_name(name: &str) -> bool {
    !name.is_empty() && name != "." && name != ".."
        && !name.contains('/') && !name.chars().any(char::is_control)
}

fn error<T>(_: T) -> String { "Could not read the remote folder over SFTP.".into() }

fn send(out: &mut impl Write, kind: u8, id_or_version: u32, data: &[u8]) -> Result<(), String> {
    out.write_all(&((data.len() + 5) as u32).to_be_bytes()).map_err(error)?;
    out.write_all(&[kind]).map_err(error)?;
    out.write_all(&id_or_version.to_be_bytes()).map_err(error)?;
    out.write_all(data).map_err(error)?;
    out.flush().map_err(error)
}

fn receive(input: &mut impl Read) -> Result<Vec<u8>, String> {
    let mut header = [0; 4];
    input.read_exact(&mut header).map_err(error)?;
    let size = u32::from_be_bytes(header) as usize;
    if !(5..=SSH_FOLDER_MAX_PACKET).contains(&size) { return Err(error(())); }
    let mut body = vec![0; size];
    input.read_exact(&mut body).map_err(error)?;
    Ok(body)
}

fn string(bytes: &[u8]) -> Vec<u8> {
    let mut result = Vec::with_capacity(bytes.len() + 4);
    result.extend_from_slice(&(bytes.len() as u32).to_be_bytes());
    result.extend_from_slice(bytes);
    result
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, count: usize) -> Result<&'a [u8], String> {
        let (value, rest) = self.0.split_at_checked(count).ok_or_else(|| error(()))?;
        self.0 = rest;
        Ok(value)
    }

    fn number(&mut self) -> Result<u32, String> {
        Ok(u32::from_be_bytes(self.take(4)?.try_into().map_err(error)?))
    }

    fn bytes(&mut self) -> Result<&'a [u8], String> {
        let length = self.number()? as usize;
        self.take(length)
    }

    fn attributes(&mut self) -> Result<(Option<u64>, Option<u32>), String> {
        let flags = self.number()?;
        let size = if flags & 1 != 0 { Some(u64::from_be_bytes(self.take(8)?.try_into().map_err(error)?)) } else { None };
        if flags & 2 != 0 { self.take(8)?; }
        let mode = if flags & 4 != 0 { Some(self.number()?) } else { None };
        if flags & 8 != 0 { self.take(8)?; }
        if flags & 0x8000_0000 != 0 {
            let count = self.number()?;
            if count > 128 { return Err(error(())); }
            for _ in 0..count { self.bytes()?; self.bytes()?; }
        }
        Ok((size, mode))
    }
}

fn handshake(out: &mut impl Write, input: &mut impl Read) -> Result<bool, String> {
    send(out, 1, 3, &[])?;
    let version = receive(input)?;
    if version[0] != 2 || Reader(&version[1..]).number()? != 3 { return Err(error(())); }
    let mut extensions = Reader(&version[5..]);
    let mut atomic_replace = false;
    while !extensions.0.is_empty() {
        let name = extensions.bytes()?;
        let version = extensions.bytes()?;
        atomic_replace |= name == b"posix-rename@openssh.com" && version == b"1";
    }
    Ok(atomic_replace)
}

fn check_regular(reply: &[u8], id: u32) -> Result<(u32, Option<(u32, u32)>), String> {
    let mut reply_body = Reader(&reply[1..]);
    if reply_body.number()? != id || reply[0] != 105 {
        return Err("Could not open the remote file.".into());
    }
    let mut identity = Reader(&reply[5..]);
    let flags = identity.number()?;
    if flags & 1 != 0 { identity.take(8)?; }
    let owner = if flags & 2 != 0 { Some((identity.number()?, identity.number()?)) } else { None };
    let (size, mode) = reply_body.attributes()?;
    if !mode.is_some_and(|mode| mode & 0o170000 == 0o100000) {
        return Err("Only regular remote files can be previewed.".into());
    }
    if size.is_some_and(|size| size > SSH_FILE_MAX_BYTES as u64) {
        return Err("Remote file exceeds the preview size limit.".into());
    }
    Ok((mode.expect("validated file mode"), owner))
}

fn read_file(out: &mut impl Write, input: &mut impl Read, path: &str) -> Result<RemoteFile, String> {
    handshake(out, input)?;
    let (bytes, _) = read_file_bytes(out, input, path)?;
    decode_text(&bytes)
}

fn reply_status(input: &mut impl Read, id: u32) -> Result<(), String> {
    let reply = receive(input)?;
    let mut reader = Reader(&reply[1..]);
    if reply[0] == 101 && reader.number()? == id && reader.number()? == 0 { Ok(()) }
    else { Err("The SSH server refused the file operation.".into()) }
}

fn decode_text(bytes: &[u8]) -> Result<RemoteFile, String> {
    if bytes.len() > SSH_FILE_MAX_BYTES {
        return Err("Remote file exceeds the preview size limit.".into());
    }
    let text = std::str::from_utf8(bytes).map_err(|_| "Remote file is not UTF-8 text.")?;
    if text.chars().any(|ch| ch.is_control() && !matches!(ch, '\n' | '\r' | '\t')) {
        return Err("Remote file is not UTF-8 text.".into());
    }
    if text.split('\n').count() > SSH_FILE_MAX_LINES {
        return Err("Remote file has too many lines to preview.".into());
    }
    Ok(RemoteFile { content: text.strip_prefix('\u{feff}').unwrap_or(text).replace("\r\n", "\n"),
        size: bytes.len(), version: format!("{:x}", Sha256::digest(bytes)) })
}

type FileMode = (u32, Option<(u32, u32)>);

fn read_file_bytes(out: &mut impl Write, input: &mut impl Read, path: &str) -> Result<(Vec<u8>, FileMode), String> {
    let path_field = string(path.as_bytes());
    // LSTAT loại thư mục, symlink và thiết bị trước khi gửi OPEN chỉ đọc.
    send(out, 7, 1, &path_field)?;
    check_regular(&receive(input)?, 1)?;
    let mut open = path_field;
    open.extend(1u32.to_be_bytes()); // SSH_FXF_READ
    open.extend(0u32.to_be_bytes()); // Không gửi thuộc tính để ghi.
    send(out, 3, 2, &open)?;
    let reply = receive(input)?;
    let mut body = Reader(&reply[1..]);
    if body.number()? != 2 || reply[0] != 102 { return Err("Could not open the remote file.".into()); }
    let handle = string(body.bytes()?);
    send(out, 8, 3, &handle)?; // FSTAT xác nhận chính handle vừa mở.
    let mode = check_regular(&receive(input)?, 3)?;
    let mut bytes = Vec::new();
    for id in 4..=SSH_FILE_MAX_BYTES as u32 + 4 {
        let limit = ((SSH_FILE_MAX_BYTES + 1 - bytes.len()).min(32 * 1024)) as u32;
        let mut request = handle.clone();
        request.extend((bytes.len() as u64).to_be_bytes());
        request.extend(limit.to_be_bytes());
        send(out, 5, id, &request)?;
        let reply = receive(input)?;
        let mut body = Reader(&reply[1..]);
        if body.number()? != id { return Err(error(())); }
        if reply[0] == 101 && body.number()? == 1 {
            send(out, 4, id + 1, &handle)?;
            reply_status(input, id + 1)?;
            return Ok((bytes, mode));
        }
        if reply[0] != 103 { return Err("Could not read the remote file.".into()); }
        let data = body.bytes()?;
        if data.is_empty() || data.len() > limit as usize { return Err(error(())); }
        bytes.extend(data);
        if bytes.len() > SSH_FILE_MAX_BYTES { return Err("Remote file exceeds the preview size limit.".into()); }
    }
    Err(error(()))
}

fn save_file(
    out: &mut impl Write, input: &mut impl Read, path: &str, draft: &str, expected: &str,
) -> Result<RemoteFile, String> {
    if !handshake(out, input)? {
        return Err("This SFTP server does not support atomic file replacement.".into());
    }
    let (original, mode) = read_file_bytes(out, input, path)?;
    if decode_text(&original)?.version != expected {
        return Err("Remote file changed on the server. Your draft was kept.".into());
    }
    if mode.0 & 0o7000 != 0 {
        return Err("Remote files with special permissions cannot be replaced.".into());
    }
    let text = std::str::from_utf8(&original).map_err(error)?;
    let uniform_crlf = text.contains("\r\n") && !text.replace("\r\n", "").contains('\n');
    let normalized = draft.replace("\r\n", "\n");
    let mut updated = Vec::new();
    if original.starts_with(b"\xef\xbb\xbf") { updated.extend_from_slice(b"\xef\xbb\xbf"); }
    if uniform_crlf { updated.extend(normalized.replace('\n', "\r\n").into_bytes()); }
    else { updated.extend(normalized.into_bytes()); }
    let preview = decode_text(&updated)?;

    let name = format!(".apex-save-{}", uuid::Uuid::new_v4().simple());
    let temporary = path.rsplit_once('/').map_or_else(|| name.clone(), |(parent, _)| format!("{parent}/{name}"));
    let temporary_field = string(temporary.as_bytes());
    let mut open = temporary_field.clone();
    open.extend((2u32 | 8 | 32).to_be_bytes()); // WRITE | CREAT | EXCL.
    open.extend(4u32.to_be_bytes());
    open.extend(0o600u32.to_be_bytes());
    send(out, 3, 1, &open)?;
    let reply = receive(input)?;
    let mut body = Reader(&reply[1..]);
    if body.number()? != 1 || reply[0] != 102 { return Err("Could not create a temporary remote file.".into()); }
    let handle = string(body.bytes()?);
    let result = (|| {
        for (index, chunk) in updated.chunks(32 * 1024).enumerate() {
            let mut write = handle.clone();
            write.extend(((index * 32 * 1024) as u64).to_be_bytes());
            write.extend(string(chunk));
            send(out, 6, 2, &write)?;
            reply_status(input, 2)?;
        }

        send(out, 8, 2, &handle)?;
        let (_, temporary_owner) = check_regular(&receive(input)?, 2)?;
        let mut attributes = handle.clone();
        match mode.1 {
            Some(owner) if Some(owner) != temporary_owner => {
                attributes.extend(6u32.to_be_bytes());
                attributes.extend(owner.0.to_be_bytes());
                attributes.extend(owner.1.to_be_bytes());
            }
            _ => attributes.extend(4u32.to_be_bytes()),
        }
        attributes.extend((mode.0 & 0o777).to_be_bytes());
        send(out, 10, 2, &attributes)?; // FSETSTAT giữ quyền và chủ sở hữu khi server cung cấp.
        reply_status(input, 2)?;
        send(out, 4, 2, &handle)?;
        reply_status(input, 2)?;

        let (latest, latest_mode) = read_file_bytes(out, input, path)?;
        if latest != original || latest_mode != mode {
            return Err("Remote file changed on the server. Your draft was kept.".into());
        }
        let mut rename = string(b"posix-rename@openssh.com");
        rename.extend(&temporary_field);
        rename.extend(string(path.as_bytes()));
        send(out, 200, 2, &rename)?;
        reply_status(input, 2)?;
        Ok(preview)
    })();
    if result.is_err() {
        // Dọn tệp tạm nếu transport còn hoạt động. Tệp đích chỉ thay ở bước rename.
        let _ = send(out, 13, 2, &temporary_field).and_then(|_| reply_status(input, 2));
    }
    result
}

fn read_folder(out: &mut impl Write, input: &mut impl Read, relative_path: &str) -> Result<Vec<RemoteEntry>, String> {
    handshake(out, input)?;

    let path = if relative_path.is_empty() { "." } else { relative_path };
    send(out, 11, 1, &string(path.as_bytes()))?; // OPENDIR
    let open = receive(input)?;
    let mut reader = Reader(&open[1..]);
    if reader.number()? != 1 || open[0] != 102 { return Err(error(())); }
    let handle = string(reader.bytes()?);

    let mut entries = BTreeMap::new();
    for id in 2..=SSH_FOLDER_MAX_PAGES + 2 {
        send(out, 12, id, &handle)?; // READDIR
        let packet = receive(input)?;
        let mut reader = Reader(&packet[1..]);
        if reader.number()? != id { return Err(error(())); }
        if packet[0] == 101 && reader.number()? == 1 { // STATUS EOF
            let _ = send(out, 4, id + 1, &handle);
            return Ok(entries.into_iter().map(|(name, directory)| RemoteEntry { name, directory }).collect());
        }
        if packet[0] != 104 { return Err(error(())); }
        let count = reader.number()? as usize;
        if count > SSH_FOLDER_MAX_ENTRIES { return Err("Remote folder has too many entries.".into()); }
        for _ in 0..count {
            let name = std::str::from_utf8(reader.bytes()?);
            reader.bytes()?; // Long name is display text and never used as a path.
            let directory = reader.attributes()?.1.is_some_and(|mode| mode & 0o170000 == 0o040000);
            if let Ok(name) = name {
                if valid_name(name) {
                    entries.insert(name.to_owned(), directory);
                    if entries.len() > SSH_FOLDER_MAX_ENTRIES {
                        return Err("Remote folder has too many entries.".into());
                    }
                }
            }
        }
    }
    Err(error(io::ErrorKind::InvalidData))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn response_file(stream: &mut Vec<u8>, bytes: &[u8]) {
        let attrs = [4u32.to_be_bytes(), 0o100644u32.to_be_bytes()].concat();
        send(stream, 105, 1, &attrs).unwrap();
        send(stream, 102, 2, &string(b"read-handle")).unwrap();
        send(stream, 105, 3, &attrs).unwrap();
        send(stream, 103, 4, &string(bytes)).unwrap();
        send(stream, 101, 5, &1u32.to_be_bytes()).unwrap();
        send(stream, 101, 6, &0u32.to_be_bytes()).unwrap();
    }

    #[test]
    fn remote_save_refuses_changes_and_uses_atomic_replacement_for_matching_version() {
        let original = b"\xef\xbb\xbforiginal\r\n";
        let expected = decode_text(original).unwrap().version;
        let extensions = [string(b"posix-rename@openssh.com"), string(b"1")].concat();
        let mut changed = Vec::new();
        send(&mut changed, 2, 3, &extensions).unwrap();
        response_file(&mut changed, b"changed outside the app\n");
        let mut requests = Vec::new();
        let failure = save_file(&mut requests, &mut changed.as_slice(), "x.txt", "my draft", &expected).err().unwrap();
        assert_eq!(failure, "Remote file changed on the server. Your draft was kept.");
        assert!(!requests.windows(b".apex-save-".len()).any(|part| part == b".apex-save-"));

        fn staged_replies(original: &[u8], latest: &[u8], extensions: &[u8]) -> Vec<u8> {
            let mut replies = Vec::new();
            send(&mut replies, 2, 3, extensions).unwrap();
            response_file(&mut replies, original);
            send(&mut replies, 102, 1, &string(b"write-handle")).unwrap();
            send(&mut replies, 101, 2, &0u32.to_be_bytes()).unwrap(); // WRITE
            let attrs = [4u32.to_be_bytes(), 0o100600u32.to_be_bytes()].concat();
            send(&mut replies, 105, 2, &attrs).unwrap();
            send(&mut replies, 101, 2, &0u32.to_be_bytes()).unwrap(); // FSETSTAT
            send(&mut replies, 101, 2, &0u32.to_be_bytes()).unwrap(); // CLOSE
            response_file(&mut replies, latest);
            send(&mut replies, 101, 2, &0u32.to_be_bytes()).unwrap(); // RENAME or REMOVE
            replies
        }

        requests.clear();
        let success = staged_replies(original, original, &extensions);
        let saved = save_file(&mut requests, &mut success.as_slice(), "x.txt", "new\n", &expected).unwrap();
        assert_eq!(saved.content, "new\n");
        assert_ne!(saved.version, expected);
        assert!(requests.windows(b"\xef\xbb\xbfnew\r\n".len()).any(|part| part == b"\xef\xbb\xbfnew\r\n"));
        assert!(requests.windows(b"posix-rename@openssh.com".len()).any(|part| part == b"posix-rename@openssh.com"));

        requests.clear();
        let raced = staged_replies(original, b"edited during upload", &extensions);
        let failure = save_file(&mut requests, &mut raced.as_slice(), "x.txt", "new\n", &expected).err().unwrap();
        assert_eq!(failure, "Remote file changed on the server. Your draft was kept.");
        assert!(!requests.windows(b"posix-rename@openssh.com".len()).any(|part| part == b"posix-rename@openssh.com"));
    }

    #[test]
    fn previews_regular_text_with_read_only_sftp_open_and_rejects_symlinks() {
        let mut stream = Vec::new();
        send(&mut stream, 2, 3, &[]).unwrap();
        let attrs = [4u32.to_be_bytes(), 0o100644u32.to_be_bytes()].concat();
        send(&mut stream, 105, 1, &attrs).unwrap();
        send(&mut stream, 102, 2, &string(b"handle")).unwrap();
        send(&mut stream, 105, 3, &attrs).unwrap();
        send(&mut stream, 103, 4, &string("chào\n".as_bytes())).unwrap();
        send(&mut stream, 101, 5, &1u32.to_be_bytes()).unwrap();
        send(&mut stream, 101, 6, &0u32.to_be_bytes()).unwrap();
        let mut requests = Vec::new();
        let file = read_file(&mut requests, &mut stream.as_slice(), "script.txt").unwrap();
        assert_eq!(file.content, "chào\n");
        let expected_open = [string(b"script.txt"), 1u32.to_be_bytes().to_vec(), 0u32.to_be_bytes().to_vec()].concat();
        assert!(requests.windows(expected_open.len()).any(|part| part == expected_open));

        let mut refused = Vec::new();
        send(&mut refused, 2, 3, &[]).unwrap();
        let link_attrs = [4u32.to_be_bytes(), 0o120777u32.to_be_bytes()].concat();
        send(&mut refused, 105, 1, &link_attrs).unwrap();
        let error = read_file(&mut Vec::new(), &mut refused.as_slice(), "link").err().unwrap();
        assert_eq!(error, "Only regular remote files can be previewed.");
    }

    #[test]
    fn reads_home_and_classifies_directory_without_using_display_name() {
        let mut stream = Vec::new();
        send(&mut stream, 2, 3, &[]).unwrap();
        send(&mut stream, 102, 1, &string(b"handle")).unwrap();
        let mut names = 3u32.to_be_bytes().to_vec();
        for (name, mode) in [(".", 0o040755u32), ("a b", 0o040755), ("note", 0o100644)] {
            names.extend(string(name.as_bytes()));
            names.extend(string(b"display data"));
            names.extend(4u32.to_be_bytes());
            names.extend(mode.to_be_bytes());
        }
        send(&mut stream, 104, 2, &names).unwrap();
        send(&mut stream, 101, 3, &1u32.to_be_bytes()).unwrap();
        let mut requests = Vec::new();
        let entries = read_folder(&mut requests, &mut stream.as_slice(), "").unwrap();
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].name, "a b");
        assert!(entries[0].directory);
        assert!(!entries[1].directory);
        assert!(requests.windows(5).any(|bytes| bytes == b"\0\0\0\x01."));
        assert!(!valid_path("../elsewhere"));
        assert!(!valid_path("/absolute"));
        assert!(valid_path("a b/sub"));
    }
}
