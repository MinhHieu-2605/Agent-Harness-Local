//! User-initiated mutations scoped to an open workspace.
use super::{descriptor_path, io, open_checked, safe_relative, FileAccess, Result};
use serde::Deserialize;
use std::{ffi::CString, fs, os::{fd::AsRawFd, unix::fs::DirBuilderExt}, path::{Path, PathBuf}, process::Command};

#[derive(Deserialize)]
#[serde(tag = "operation", rename_all = "kebab-case")]
enum Mutation {
    CreateFile { name: String },
    CreateFolder { name: String },
    Rename { name: String, directory: bool },
    Trash { directory: bool },
}

fn entry_name(name: &str) -> Result<&str> {
    if name.is_empty() || name == "." || name == ".." || name.len() > 255
        || name.contains(['/', '\\', ':']) || name.chars().any(char::is_control)
    {
        return Err("Enter a valid file or folder name.".into());
    }
    Ok(name)
}

impl FileAccess {
    pub fn mutate_workspace_entry(&self, request: serde_json::Value) -> Result<()> {
        let root = self.workspace_root(request["workspaceId"].as_str().ok_or("Choose a folder first.")?)?;
        let relative = request["relativePath"].as_str()
            .filter(|path| safe_relative(path, true))
            .ok_or("The file is outside the selected folder.")?;
        let mutation: Mutation = serde_json::from_value(request.clone()).map_err(|error| error.to_string())?;
        let relative = Path::new(relative);
        let (parent, source) = match mutation {
            Mutation::CreateFile { .. } | Mutation::CreateFolder { .. } => (relative, None),
            _ => {
                let name = relative.file_name().and_then(|name| name.to_str()).ok_or("Select a file or folder.")?;
                (relative.parent().ok_or("Select a file or folder.")?, Some(entry_name(name)?))
            }
        };
        let parent = root.join(parent);
        let dir = open_checked(&parent, Some(&root), true, false)?;
        let anchored = PathBuf::from(format!("/proc/self/fd/{}", dir.as_raw_fd()));
        if let Some(source) = source {
            let directory = matches!(mutation, Mutation::Rename { directory: true, .. } | Mutation::Trash { directory: true });
            open_checked(&parent.join(source), Some(&root), directory, false)?;
        }
        match mutation {
            Mutation::CreateFile { name } => {
                fs::OpenOptions::new().write(true).create_new(true)
                    .open(anchored.join(entry_name(&name)?)).map_err(io)?;
            }
            Mutation::CreateFolder { name } => fs::create_dir(anchored.join(entry_name(&name)?)).map_err(io)?,
            Mutation::Rename { name, .. } => {
                let from = CString::new(source.ok_or("Select a file or folder.")?).map_err(io_name)?;
                let to = CString::new(entry_name(&name)?).map_err(io_name)?;
                if from != to && unsafe {
                    libc::syscall(libc::SYS_renameat2, dir.as_raw_fd(), from.as_ptr(),
                        dir.as_raw_fd(), to.as_ptr(), libc::RENAME_NOREPLACE)
                } != 0 {
                    return Err(io(std::io::Error::last_os_error()));
                }
            }
            Mutation::Trash { .. } => {
                use gtk::gio::{self, prelude::FileExt};
                if descriptor_path(&dir)? != parent {
                    return Err("The folder changed on disk. Try again.".into());
                }
                let path = parent.join(source.ok_or("Select a file or folder.")?);
                gio::File::for_path(path).trash(None::<&gio::Cancellable>)
                    .map_err(|_| "Could not move this item to Trash.".to_owned())?;
            }
        }
        Ok(())
    }
}

fn io_name(_: std::ffi::NulError) -> String {
    "Enter a valid file or folder name.".into()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Transfer {
    mode: TransferMode,
    source_workspace_id: String,
    source_path: String,
    destination_workspace_id: String,
    destination_path: String,
    directory: bool,
    keep_both: bool,
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum TransferMode { Copy, Cut }

struct CopyStage(PathBuf);
impl Drop for CopyStage {
    fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); }
}

impl FileAccess {
    pub fn transfer_workspace_entry(&self, request: serde_json::Value) -> Result<serde_json::Value> {
        let transfer: Transfer = serde_json::from_value(request).map_err(|error| error.to_string())?;
        let source_root = self.workspace_root(&transfer.source_workspace_id)?;
        let dest_root = self.workspace_root(&transfer.destination_workspace_id)?;
        if !safe_relative(&transfer.source_path, false) || !safe_relative(&transfer.destination_path, true) {
            return Err("The file is outside the selected folder.".into());
        }
        let source = Path::new(&transfer.source_path);
        let original_name = entry_name(source.file_name().and_then(|name| name.to_str()).ok_or("Select a file or folder.")?)?;
        let source_parent = source_root.join(source.parent().ok_or("Select a file or folder.")?);
        let dest_parent = dest_root.join(&transfer.destination_path);
        let source_dir = open_checked(&source_parent, Some(&source_root), true, false)?;
        let dest_dir = open_checked(&dest_parent, Some(&dest_root), true, false)?;
        let source_path = source_parent.join(original_name);
        open_checked(&source_path, Some(&source_root), transfer.directory, false)?;
        if transfer.directory && dest_parent.starts_with(&source_path) {
            return Err("A folder cannot be pasted into itself or its subfolders.".into());
        }
        if transfer.mode == TransferMode::Cut && source_parent == dest_parent {
            return Ok(serde_json::json!({"status":"done","name":original_name}));
        }
        let dest_at = PathBuf::from(format!("/proc/self/fd/{}", dest_dir.as_raw_fd()));
        let name = if entry_exists(&dest_at.join(original_name))? {
            if !transfer.keep_both {
                return Ok(serde_json::json!({"status":"conflict","name":original_name}));
            }
            available_copy_name(&dest_at, original_name, transfer.directory)?
        } else { original_name.to_owned() };
        let dest_name = CString::new(name.as_str()).map_err(io_name)?;
        let move_entry = |from_dir: i32, from: &CString| {
            if unsafe { libc::syscall(libc::SYS_renameat2, from_dir, from.as_ptr(),
                dest_dir.as_raw_fd(), dest_name.as_ptr(), libc::RENAME_NOREPLACE) } == 0 {
                Ok(serde_json::json!({"status":"done","name":name}))
            } else {
                let failure = std::io::Error::last_os_error();
                match failure.raw_os_error() {
                    Some(libc::EEXIST | libc::ENOTEMPTY) => Ok(serde_json::json!({"status":"conflict","name":original_name})),
                    Some(libc::EXDEV) => Err("Cannot cut between drives. Copy the item instead.".into()),
                    _ => Err(io(failure)),
                }
            }
        };
        if transfer.mode == TransferMode::Cut {
            if descriptor_path(&source_dir)? != source_parent || descriptor_path(&dest_dir)? != dest_parent {
                return Err("The folder changed on disk. Try again.".into());
            }
            return move_entry(source_dir.as_raw_fd(), &CString::new(original_name).map_err(io_name)?);
        }
        let stage_path = dest_at.join(format!(".apex-copy-{}", uuid::Uuid::new_v4()));
        fs::DirBuilder::new().mode(0o700).create(&stage_path).map_err(io)?;
        let stage = CopyStage(stage_path);
        let pid = std::process::id();
        let source_at = PathBuf::from(format!("/proc/{pid}/fd/{}", source_dir.as_raw_fd())).join(original_name);
        let staged_entry = PathBuf::from(format!("/proc/{pid}/fd/{}", dest_dir.as_raw_fd()))
            .join(stage.0.file_name().ok_or("Could not prepare the copy.")?).join("item");
        let output = Command::new("/usr/bin/cp").args(["-a", "--"])
            .arg(source_at).arg(staged_entry).output().map_err(io)?;
        if !output.status.success() {
            return Err("Could not copy this item.".into());
        }
        if descriptor_path(&dest_dir)? != dest_parent {
            return Err("The folder changed on disk. Try again.".into());
        }
        let stage_dir = fs::File::open(&stage.0).map_err(io)?;
        move_entry(stage_dir.as_raw_fd(), &CString::new("item").map_err(io_name)?)
    }
}

fn entry_exists(path: &Path) -> Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(io(error)),
    }
}

fn available_copy_name(parent: &Path, name: &str, directory: bool) -> Result<String> {
    let extension = if directory { "" } else { Path::new(name).extension().and_then(|part| part.to_str()).unwrap_or("") };
    let (stem, suffix) = if extension.is_empty() { (name, "") } else {
        let index = name.len() - extension.len() - 1;
        name.split_at(index)
    };
    for number in 1..=10_000 {
        let marker = format!(" ({number})");
        let budget = 255 - marker.len();
        let suffix = if suffix.len() >= budget { "" } else { suffix };
        let stem = &stem[..stem.floor_char_boundary(stem.len().min(budget - suffix.len()))];
        let candidate = format!("{stem}{marker}{suffix}");
        if !entry_exists(&parent.join(&candidate))? { return Ok(candidate); }
    }
    Err("Could not find an available name.".into())
}
