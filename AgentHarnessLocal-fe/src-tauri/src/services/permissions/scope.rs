// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Context chỉ tải từ Store; đường dẫn được kiểm tra qua descriptor ===
use super::{Action, ApprovalMode};
use crate::{config::*, storage::Store};
use serde::Serialize;
use std::{
    ffi::CString,
    fs::{self, File, OpenOptions},
    os::{
        fd::{AsRawFd, FromRawFd},
        unix::fs::{MetadataExt, OpenOptionsExt},
    },
    path::{Component, Path, PathBuf},
};
const MISSING_PROJECT_PATH: &str =
    "The requested project path does not exist. Create any missing parent folder first.";
const EXISTING_DIRECTORY_TARGET: &str = "Directory target already exists";

pub(crate) enum DirectoryTarget {
    Folder,
    File,
    ParentFile(PathBuf),
}

enum PathIssue {
    Invalid(&'static str),
    FolderExpected(PathBuf),
}

impl PathIssue {
    fn message(self) -> &'static str {
        match self {
            Self::Invalid(message) => message,
            Self::FolderExpected(_) => "The path must point to a folder.",
        }
    }
}

impl From<&'static str> for PathIssue {
    fn from(message: &'static str) -> Self {
        Self::Invalid(message)
    }
}

#[derive(PartialEq, Eq)]
pub(super) struct Scope {
    pub session_generation: i64,
    pub project_generation: Option<String>,
    pub mode: ApprovalMode,
    pub session_id: String,
    pub revision: Option<i64>,
    pub project_id: Option<String>,
    pub root: Option<PathBuf>,
    pub private: Vec<PathBuf>,
}
#[derive(Debug, PartialEq, Eq, Serialize)]
pub(super) struct Stamp {
    dev: u64,
    ino: u64,
    len: u64,
    modified: i64,
    modified_ns: i64,
    changed: i64,
    changed_ns: i64,
}
fn stamp(meta: &fs::Metadata) -> Stamp {
    Stamp {
        dev: meta.dev(),
        ino: meta.ino(),
        len: meta.len(),
        modified: meta.mtime(),
        modified_ns: meta.mtime_nsec(),
        changed: meta.ctime(),
        changed_ns: meta.ctime_nsec(),
    }
}
fn protected(path: &Path, private: &[PathBuf]) -> bool {
    private.iter().any(|root| path.starts_with(root))
        || path.components().any(|part| {
            let name = part.as_os_str().to_string_lossy().to_lowercase();
            AGENT_PROTECTED_NAMES.contains(&name.as_str())
                || name.starts_with(".env.")
                || AGENT_PROTECTED_SUFFIXES
                    .iter()
                    .any(|suffix| name.ends_with(suffix))
        })
}
pub(super) fn canonical_private_path(path: &Path) -> Result<PathBuf, String> {
    match path.canonicalize() {
        Ok(path) => Ok(path),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            if fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_symlink()) {
                return Err("Private path has a dangling symlink".into());
            }
            let parent = path.parent().ok_or("Invalid private path")?;
            let name = path.file_name().ok_or("Invalid private path")?;
            Ok(canonical_private_path(parent)?.join(name))
        }
        Err(error) => Err(error.to_string()),
    }
}
impl Scope {
    pub(super) fn existing_directory_target(&self, path: &str) -> Option<DirectoryTarget> {
        match self.checked_path_stamps(&Action::CreateDirectory { path: path.into() }) {
            Err(PathIssue::FolderExpected(file)) => return Some(DirectoryTarget::ParentFile(file)),
            Err(PathIssue::Invalid(EXISTING_DIRECTORY_TARGET)) => {}
            _ => return None,
        }
        if self.path_stamps(&Action::List {path:path.into()}).is_ok() {
            Some(DirectoryTarget::Folder)
        } else if self.path_stamps(&Action::Read {path:path.into()}).is_ok() {
            Some(DirectoryTarget::File)
        } else {
            None
        }
    }

    pub(super) fn first_missing_directory_parent(&self, path: &str) -> Option<String> {
        // Check the full path before suggesting any change to an ancestor.
        if !matches!(self.path_stamps(&Action::CreateDirectory {path:path.into()}), Err(MISSING_PROJECT_PATH)) {
            return None;
        }
        let normalized: PathBuf = Path::new(path).components().filter_map(|part| match part {
            Component::Normal(name) => Some(name),
            _ => None,
        }).collect();
        let mut missing = None;
        for ancestor in normalized.ancestors().skip(1) {
            let name = ancestor.to_str()?;
            if name.is_empty() {
                break;
            }
            match self.path_stamps(&Action::List {path:name.into()}) {
                Ok(_) => break,
                Err(MISSING_PROJECT_PATH) => missing = Some(name.to_owned()),
                Err(_) => return None,
            }
        }
        missing
    }

    pub fn load(store: &Store, id: &str) -> Result<Self, String> {
        let home = std::env::var_os("HOME")
            .map(PathBuf::from)
            .map(|p| p.canonicalize().map_err(|e| e.to_string()))
            .transpose()?;
        Self::load_with_home(store, id, home)
    }
    pub(super) fn load_with_home(
        store: &Store,
        id: &str,
        home: Option<PathBuf>,
    ) -> Result<Self, String> {
        let (session, session_generation) = store.load_session_with_generation(id)?;
        let mode = ApprovalMode::from_session(&session)?;
        let project_id = match session.get("folderId") {
            None | Some(serde_json::Value::Null) => None,
            Some(value) => Some(value.as_str().ok_or("Invalid project ID")?.to_owned()),
        };
        let mut private = vec![store
            .private_directory()
            .canonicalize()
            .map_err(|e| e.to_string())?];
        if let Some(home) = &home {
            private.push(canonical_private_path(&home.join(CODE_BOX_CACHE))?);
        }
        let mut project_generation = None;
        let root = project_id
            .as_deref()
            .map(|id| -> Result<PathBuf, String> {
                let (saved, generation) = store.get_project_scope(id)?;
                project_generation = Some(generation);
                let actual = saved.canonicalize().map_err(|e| e.to_string())?;
                if saved != actual
                    || !actual.is_dir()
                    || actual.parent().is_none()
                    || home.as_ref() == Some(&actual)
                    || protected(&actual, &private)
                {
                    return Err("Invalid agent project scope".into());
                }
                Ok(actual)
            })
            .transpose()?;
        Ok(Self {
            session_generation,
            project_generation,
            mode,
            session_id: id.into(),
            revision: session.get("revision").and_then(|v| v.as_i64()),
            project_id,
            root,
            private,
        })
    }
    pub fn path_stamps(&self, action: &Action) -> Result<Vec<Stamp>, &'static str> {
        self.checked_path_stamps(action).map_err(PathIssue::message)
    }

    fn checked_path_stamps(&self, action: &Action) -> Result<Vec<Stamp>, PathIssue> {
        if matches!(action, Action::CodeMode { .. })
            || (matches!(action, Action::RunSandbox { .. }) && self.root.is_some()) {
            return self.checked_path_stamps(&Action::List { path: ".".into() });
        }
        if let Action::Copy { source, destination } = action {
            let mut stamps = self.stamp_path(source, false, false, false, false, true)?;
            stamps.extend(self.stamp_path(destination, true, false, false, true, false)?);
            return Ok(stamps);
        }
        let (path, allow_new, want_directory, allow_root) = match action {
            Action::Read { path } => (path, false, false, false),
            Action::List { path } | Action::Search { path } => (path, false, true, true),
            Action::Write { path, .. } => (path, true, false, false),
            Action::CreateDirectory { path } => (path, true, true, false),
            Action::Delete { path } => (path, false, false, false),
            _ => return Ok(vec![]),
        };
        self.stamp_path(
            path, allow_new, want_directory, allow_root,
            matches!(action, Action::CreateDirectory { .. }),
            matches!(action, Action::Read { .. } | Action::Write { .. }),
        )
    }
    fn stamp_path(
        &self, path: &str, allow_new: bool, want_directory: bool, allow_root: bool,
        require_missing: bool, require_regular: bool,
    ) -> Result<Vec<Stamp>, PathIssue> {
        const UNVERIFIED_PATH: &str = "Could not verify the project path. Check that the folder is accessible.";
        let root = self.root.as_ref().ok_or("Select a project folder before running this tool.")?;
        if Path::new(path).is_absolute() {
            return Err("Use a project-relative path, such as frontend. Absolute paths are blocked.".into());
        }
        if path.is_empty()
            || path.len() > AGENT_PERMISSION_PATH_BYTES
            || path.contains(['\0', '\\'])
        {
            return Err("Invalid project-relative path.".into());
        }
        let mut parts = vec![];
        for part in Path::new(path).components() {
            match part {
                Component::CurDir => {}
                Component::Normal(name) => parts.push(name),
                _ => return Err("The path must stay inside the selected project.".into()),
            }
        }
        if parts.len() > AGENT_PERMISSION_PATH_DEPTH || (parts.is_empty() && !allow_root) {
            return Err("Invalid project-relative path.".into());
        }
        let target = parts.iter().fold(root.clone(), |p, n| p.join(n));
        if protected(&target, &self.private) {
            return Err("This path is protected and cannot be used by the agent.".into());
        }
        let mut directory = OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW)
            .open(root)
            .map_err(|_| UNVERIFIED_PATH)?;
        if fs::canonicalize(format!("/proc/self/fd/{}", directory.as_raw_fd()))
            .map_err(|_| UNVERIFIED_PATH)?
            != *root
        {
            return Err(UNVERIFIED_PATH.into());
        }
        let mut stamps = vec![stamp(&directory.metadata().map_err(|_| UNVERIFIED_PATH)?)];
        for (index, name) in parts.iter().enumerate() {
            let last = index + 1 == parts.len();
            let pinned =
                PathBuf::from(format!("/proc/self/fd/{}", directory.as_raw_fd())).join(name);
            let meta = match fs::symlink_metadata(&pinned) {
                Ok(meta) => meta,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound && last && allow_new => {
                    return Ok(stamps)
                }
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                    return Err(MISSING_PROJECT_PATH.into());
                }
                Err(_) => return Err(UNVERIFIED_PATH.into()),
            };
            if meta.is_file() && meta.nlink() > 1 {
                return Err("This path is protected and cannot be used by the agent.".into());
            }
            if meta.file_type().is_symlink() {
                return Err("This path is protected and cannot be used by the agent.".into());
            }
            if !meta.is_dir() && !meta.is_file() {
                return Err("This path is protected and cannot be used by the agent.".into());
            }
            if last && require_missing {
                return Err(EXISTING_DIRECTORY_TARGET.into());
            }
            if last && require_regular && !meta.is_file() {
                return Err("Only regular files are supported.".into());
            }
            if (!last || want_directory) && !meta.is_dir() {
                let prefix = parts[..=index].iter().collect::<PathBuf>();
                return Err(PathIssue::FolderExpected(prefix));
            }
            stamps.push(stamp(&meta));
            if !last {
                let name = CString::new(name.as_encoded_bytes()).map_err(|_| UNVERIFIED_PATH)?;
                let fd = unsafe {
                    libc::openat(
                        directory.as_raw_fd(),
                        name.as_ptr(),
                        libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC,
                    )
                };
                if fd < 0 {
                    return Err(UNVERIFIED_PATH.into());
                }
                let next = unsafe { File::from_raw_fd(fd) };
                if stamps.last() != Some(&stamp(&next.metadata().map_err(|_| UNVERIFIED_PATH)?)) {
                    return Err(UNVERIFIED_PATH.into());
                }
                directory = next;
            }
        }
        Ok(stamps)
    }
}
