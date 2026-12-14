use super::*;
use std::{
    ffi::CString,
    fs::{File, OpenOptions},
    io::{Read, Write},
    os::{
        fd::{AsRawFd, FromRawFd},
        unix::fs::{MetadataExt, OpenOptionsExt, PermissionsExt},
    },
    path::Component,
};
#[derive(PartialEq, Eq)]
pub(super) struct Baseline {
    dev: u64,
    ino: u64,
    pub(super) mode: u32,
    pub(super) hash: Option<String>,
    directory: bool,
}
#[derive(PartialEq, Eq)]
pub(super) struct CopyStamp {
    identity: (u64, u64),
    modified: (i64, i64),
    changed: (i64, i64),
    pub(super) length: u64,
    pub(super) mode: u32,
}
pub(super) struct Target {
    root: PathBuf,
    relative: PathBuf,
    parent: File,
    name: std::ffi::OsString,
    directory: bool,
    root_stamp: (u64, u64),
}
fn err() -> String {
    std::io::Error::last_os_error().to_string()
}
fn fdpath(file: &File) -> PathBuf {
    PathBuf::from(format!("/proc/self/fd/{}", file.as_raw_fd()))
}
pub(super) fn protected(path: &Path, private: &[PathBuf]) -> bool {
    private.iter().any(|p| path.starts_with(p))
        || path.components().any(|p| {
            let n = p.as_os_str().to_string_lossy().to_lowercase();
            AGENT_PROTECTED_NAMES.contains(&n.as_str())
                || n.starts_with(".env.")
                || AGENT_PROTECTED_SUFFIXES.iter().any(|s| n.ends_with(s))
        })
}
fn openat(parent: &File, name: &std::ffi::OsStr, dir: bool) -> Result<File, String> {
    let name = CString::new(name.as_encoded_bytes()).map_err(|e| e.to_string())?;
    let fd = unsafe {
        libc::openat(
            parent.as_raw_fd(),
            name.as_ptr(),
            libc::O_RDONLY
                | libc::O_NOFOLLOW
                | libc::O_CLOEXEC
                | libc::O_NONBLOCK
                | if dir { libc::O_DIRECTORY } else { 0 },
        )
    };
    if fd < 0 {
        return Err(err());
    }
    let f = unsafe { File::from_raw_fd(fd) };
    let m = f.metadata().map_err(|e| e.to_string())?;
    if (!m.is_file() && !m.is_dir()) || (m.is_file() && m.nlink() != 1) {
        return Err("Only unlinked regular files and directories are supported".into());
    }
    Ok(f)
}
impl Target {
    pub fn open(
        root: &Path,
        path: &str,
        private: &[PathBuf],
        directory: bool,
    ) -> Result<Self, String> {
        if path.is_empty()
            || path.len() > AGENT_PERMISSION_PATH_BYTES
            || path.contains(['\0', '\\'])
            || Path::new(path).is_absolute()
        {
            return Err("Invalid project-relative path".into());
        }
        let mut parts = vec![];
        for p in Path::new(path).components() {
            match p {
                Component::Normal(p) => parts.push(p.to_os_string()),
                Component::CurDir => {}
                _ => return Err("Path escapes project".into()),
            }
        }
        if parts.len() > AGENT_PERMISSION_PATH_DEPTH || (!directory && parts.is_empty()) {
            return Err("Invalid target path".into());
        }
        let relative: PathBuf = parts.iter().collect();
        if protected(&root.join(&relative), private) {
            return Err("Protected agent path".into());
        }
        let mut parent = OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW)
            .open(root)
            .map_err(|e| e.to_string())?;
        if fdpath(&parent).canonicalize().map_err(|e| e.to_string())? != root {
            return Err("Project scope changed".into());
        }
        let root_meta = parent.metadata().map_err(|e| e.to_string())?;
        let root_stamp = (root_meta.dev(), root_meta.ino());
        let name = parts.pop().unwrap_or_else(|| ".".into());
        for p in parts {
            parent = openat(&parent, &p, true)?;
        }
        Ok(Self {
            root: root.into(),
            relative,
            parent,
            name,
            directory,
            root_stamp,
        })
    }
    pub fn pinned_path(&self) -> PathBuf {
        self.path()
    }
    fn path(&self) -> PathBuf {
        fdpath(&self.parent).join(&self.name)
    }
    fn attached(&self) -> Result<(), String> {
        let expected = self.root.join(&self.relative);
        let actual = fdpath(&self.parent)
            .canonicalize()
            .map_err(|e| e.to_string())?
            .join(&self.name);
        if actual.components().collect::<Vec<_>>() != expected.components().collect::<Vec<_>>() {
            return Err("Project path moved during approval".into());
        }
        let root = OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW)
            .open(&self.root)
            .map_err(|e| e.to_string())?;
        let root_meta = root.metadata().map_err(|e| e.to_string())?;
        if (root_meta.dev(), root_meta.ino()) != self.root_stamp
            || fdpath(&root).canonicalize().map_err(|e| e.to_string())? != self.root
        {
            return Err("Project root changed".into());
        }
        Ok(())
    }
    pub fn baseline(&self, allow_new: bool) -> Result<(Baseline, String), String> {
        self.attached()?;
        match fs::symlink_metadata(self.path()) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound && allow_new => Ok((
                Baseline {
                    dev: 0,
                    ino: 0,
                    mode: 0,
                    hash: None,
                    directory: false,
                },
                String::new(),
            )),
            Err(e) => Err(e.to_string()),
            Ok(_) => {
                let f = openat(&self.parent, &self.name, self.directory)?;
                let m = f.metadata().map_err(|e| e.to_string())?;
                if self.directory != m.is_dir() {
                    return Err("Unexpected target type".into());
                }
                let text = if m.is_file() {
                    read_text(f)?
                } else {
                    String::new()
                };
                Ok((
                    Baseline {
                        dev: m.dev(),
                        ino: m.ino(),
                        mode: m.mode() & 0o777,
                        hash: m.is_file().then(|| digest(text.as_bytes())),
                        directory: m.is_dir(),
                    },
                    text,
                ))
            }
        }
    }
    pub fn revalidate(&self, base: &Baseline) -> Result<(), String> {
        let (current, _) = self.baseline(base.hash.is_none() && !base.directory)?;
        if &current != base {
            return Err("File changed after preview; request approval again".into());
        }
        Ok(())
    }
    pub fn require_missing(&self) -> Result<(), PrepareError> {
        self.attached()?;
        match fs::symlink_metadata(self.path()) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error.to_string().into()),
            Ok(entry) if entry.file_type().is_symlink() => Err(PrepareError::Blocked(
                "This path is protected and cannot be used by the agent.".into(),
            )),
            Ok(_) => Err("Directory target already exists".into()),
        }
    }
    pub fn create_directory(&self) -> Result<(), String> {
        self.attached()?;
        // The parent is pinned and create_dir fails if any target already exists.
        fs::create_dir(self.path()).map_err(|error| error.to_string())
    }
    pub fn read(&self) -> Result<String, String> {
        read_text(openat(&self.parent, &self.name, false)?)
    }
    pub fn open_copy_source(&self) -> Result<(File, CopyStamp), String> {
        self.attached()?;
        let file = openat(&self.parent, &self.name, false)?;
        let meta = file.metadata().map_err(|error| error.to_string())?;
        if !meta.is_file() || meta.nlink() != 1 {
            return Err("Only regular project files can be copied".into());
        }
        Ok((file, CopyStamp {
            identity: (meta.dev(), meta.ino()),
            modified: (meta.mtime(), meta.mtime_nsec()),
            changed: (meta.ctime(), meta.ctime_nsec()),
            length: meta.len(),
            mode: meta.mode() & 0o777,
        }))
    }
    pub fn copy_destination(&self) -> Result<Baseline, String> {
        self.attached()?;
        match fs::symlink_metadata(self.path()) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                Ok(Baseline { dev: 0, ino: 0, mode: 0, hash: None, directory: false })
            }
            Err(error) => Err(error.to_string()),
            Ok(_) => Err("Copy destination already exists".into()),
        }
    }
    pub fn write(&self, content: &str, base: &Baseline) -> Result<(), String> {
        self.write_with_mode(content, base, base.hash.is_some().then_some(base.mode))
    }
    pub fn restore(&self, content: &str, mode: u32) -> Result<(), String> {
        let (missing, _) = self.baseline(true)?;
        if missing.hash.is_some() {
            return Err("A file already exists at this path.".into());
        }
        self.write_with_mode(content, &missing, Some(mode))
    }
    fn write_with_mode(
        &self,
        content: &str,
        base: &Baseline,
        mode: Option<u32>,
    ) -> Result<(), String> {
        self.write_contents(base, mode, |file| file.write_all(content.as_bytes()).map_err(|error| error.to_string()))
    }
    pub(super) fn write_contents(
        &self, base: &Baseline, mode: Option<u32>, write: impl FnOnce(&mut File) -> Result<(), String>,
    ) -> Result<(), String> {
        self.revalidate(base)?;
        let temp = format!(".agent-write-{}", uuid::Uuid::new_v4());
        let tmp = fdpath(&self.parent).join(&temp);
        struct Cleanup(PathBuf);
        impl Drop for Cleanup {
            fn drop(&mut self) {
                let _ = fs::remove_file(&self.0);
            }
        }
        let _cleanup = Cleanup(tmp.clone());
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .custom_flags(libc::O_NOFOLLOW)
            .open(&tmp)
            .map_err(|e| e.to_string())?;
        if let Some(mode) = mode {
            file.set_permissions(fs::Permissions::from_mode(mode))
                .map_err(|e| e.to_string())?;
        }
        write(&mut file)?;
        file.sync_all().map_err(|e| e.to_string())?;
        self.revalidate(base)?;
        let from = CString::new(temp).unwrap();
        let to = CString::new(self.name.as_encoded_bytes()).map_err(|e| e.to_string())?;
        let rc = unsafe {
            libc::syscall(
                libc::SYS_renameat2,
                self.parent.as_raw_fd(),
                from.as_ptr(),
                self.parent.as_raw_fd(),
                to.as_ptr(),
                if base.hash.is_none() {
                    libc::RENAME_NOREPLACE
                } else {
                    0
                },
            )
        };
        if rc != 0 {
            return Err(err());
        }
        self.parent.sync_all().map_err(|e| e.to_string())?;
        Ok(())
    }
    pub fn delete(&self, base: &Baseline) -> Result<(), String> {
        self.revalidate(base)?;
        if base.directory || base.hash.is_none() {
            return Err("Delete supports existing regular files only".into());
        }
        let name = CString::new(self.name.as_encoded_bytes()).map_err(|e| e.to_string())?;
        if unsafe { libc::unlinkat(self.parent.as_raw_fd(), name.as_ptr(), 0) } != 0 {
            return Err(err());
        }
        Ok(())
    }
    fn directory(&self) -> Result<File, String> {
        openat(&self.parent, &self.name, true)
    }
    pub fn listing(&self, private: &[PathBuf], cancel: &AtomicBool) -> Result<(String, Vec<String>), String> {
        let dir = self.directory()?;
        let mut out = String::new();
        let mut directories = Vec::new();
        for entry in fs::read_dir(fdpath(&dir))
            .map_err(|e| e.to_string())?
            .take(AGENT_TOOL_SEARCH_FILES)
        {
            if cancel.load(Ordering::Acquire) {
                return Err("Agent stopped".into());
            }
            let entry = entry.map_err(|e| e.to_string())?;
            let relative = self.relative.join(entry.file_name());
            if protected(&self.root.join(&relative), private) {
                continue;
            }
            let Ok(f) = openat(&dir, &entry.file_name(), false) else {
                continue;
            };
            let meta = f.metadata().map_err(|e| e.to_string())?;
            if meta.is_dir() {
                if let Some(path) = relative.to_str() {
                    directories.push(path.to_owned());
                }
            }
            let line = format!(
                "{}{}\n",
                relative.display(),
                if meta.is_dir() { "/" } else { "" }
            );
            out.push_str(&truncate(
                &line,
                AGENT_TOOL_OUTPUT_BYTES.saturating_sub(out.len()),
            ));
            if out.len() >= AGENT_TOOL_OUTPUT_BYTES {
                break;
            }
        }
        directories.sort_unstable();
        Ok((out, directories))
    }
    pub fn search(
        &self,
        query: &str,
        private: &[PathBuf],
        cancel: &AtomicBool,
    ) -> Result<String, String> {
        let mut stack = vec![(self.directory()?, self.relative.clone(), 0usize)];
        let mut count = 0;
        let mut lines = 0;
        let mut out = String::new();
        while let Some((directory, relative, depth)) = stack.pop() {
            if depth > AGENT_PERMISSION_PATH_DEPTH {
                continue;
            }
            for entry in fs::read_dir(fdpath(&directory)).map_err(|e| e.to_string())? {
                if cancel.load(Ordering::Acquire) {
                    return Err("Agent stopped".into());
                }
                count += 1;
                if count > AGENT_TOOL_SEARCH_FILES {
                    return Ok(out);
                }
                let entry = entry.map_err(|e| e.to_string())?;
                let path = relative.join(entry.file_name());
                if protected(&self.root.join(&path), private) {
                    continue;
                }
                let Ok(f) = openat(&directory, &entry.file_name(), false) else {
                    continue;
                };
                let m = f.metadata().map_err(|e| e.to_string())?;
                if m.is_dir() {
                    stack.push((f, path, depth + 1));
                    continue;
                }
                if let Ok(text) = read_text(f) {
                    for (index, line) in text.lines().enumerate() {
                        if line.contains(query) {
                            let matched = format!("{}:{}:{}\n", path.display(), index + 1, line);
                            out.push_str(&truncate(
                                &matched,
                                AGENT_TOOL_OUTPUT_BYTES.saturating_sub(out.len()),
                            ));
                            lines += 1;
                            if lines >= AGENT_TOOL_SEARCH_LINES
                                || out.len() >= AGENT_TOOL_OUTPUT_BYTES
                            {
                                return Ok(out);
                            }
                        }
                    }
                }
            }
        }
        Ok(out)
    }
}
fn read_text(file: File) -> Result<String, String> {
    let meta = file.metadata().map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.nlink() != 1 || meta.len() > AGENT_TOOL_CONTENT_BYTES as u64 {
        return Err("File is not a bounded regular file".into());
    }
    let mut bytes = vec![];
    file.take(AGENT_TOOL_CONTENT_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > AGENT_TOOL_CONTENT_BYTES {
        return Err("File content exceeds limit".into());
    }
    let text = String::from_utf8(bytes).map_err(|_| "Only UTF-8 text files are supported")?;
    if text.contains('\0') {
        return Err("Binary file access blocked".into());
    }
    Ok(text)
}
pub(super) fn truncate(text: &str, max: usize) -> String {
    let mut end = text.len().min(max);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_owned()
}
