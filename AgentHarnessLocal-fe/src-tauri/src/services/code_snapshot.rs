// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Sao chép sang inode mới; không theo symlink ra dữ liệu máy thật ===
use crate::config::{CODE_BOX_SNAPSHOT_BYTES, CODE_BOX_SNAPSHOT_DEPTH, CODE_BOX_SNAPSHOT_ENTRIES};
use std::os::{
    fd::AsRawFd,
    unix::fs::{symlink, MetadataExt, OpenOptionsExt, PermissionsExt},
};
use std::{
    fs::{self, OpenOptions},
    io::{self, Read},
    path::{Path, PathBuf},
};
pub fn copy_project(source: &Path, destination: &Path, cache: &Path) -> Result<(), String> {
    let root = source.canonicalize().map_err(|e| e.to_string())?;
    if !root.is_dir() || root == cache {
        return Err("Select a project directory outside the box cache.".into());
    }
    let mut budget = (0u64, 0usize);
    copy_directory(&root, &root, destination, cache, 0, &mut budget, None)
}
fn copy_directory(
    root: &Path,
    source: &Path,
    destination: &Path,
    cache: &Path,
    depth: usize,
    budget: &mut (u64, usize),
    private: Option<&[PathBuf]>,
) -> Result<(), String> {
    if depth > CODE_BOX_SNAPSHOT_DEPTH {
        return Err("Project snapshot is too deeply nested.".into());
    }
    // Pin every directory before traversing it: O_NOFOLLOW on a file alone does
    // not protect its parent components from a concurrent symlink replacement.
    let directory = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW)
        .open(source)
        .map_err(|e| e.to_string())?;
    let pinned = PathBuf::from(format!("/proc/self/fd/{}", directory.as_raw_fd()));
    if !pinned
        .canonicalize()
        .map_err(|e| e.to_string())?
        .starts_with(root)
    {
        return Err("Project changed while preparing the box. Try again.".into());
    }
    for entry in fs::read_dir(&pinned).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if entry.file_name() == ".git" || path.canonicalize().is_ok_and(|p| p == cache) {
            continue;
        }
        budget.1 += 1;
        if budget.1 > CODE_BOX_SNAPSHOT_ENTRIES {
            return Err("Project snapshot contains too many files.".into());
        }
        let metadata = fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
        if let Some(private) = private {
            let absolute = pinned
                .canonicalize()
                .map_err(|e| e.to_string())?
                .join(entry.file_name());
            if agent_protected(&absolute, private)
                || metadata.file_type().is_symlink()
                || (metadata.is_file() && metadata.nlink() != 1)
            {
                continue;
            }
        }
        let target = destination.join(entry.file_name());
        if metadata.file_type().is_symlink() {
            let link = fs::read_link(&path).map_err(|e| e.to_string())?;
            let link = if link.is_absolute() && link.starts_with(root) {
                PathBuf::from("/workspace").join(link.strip_prefix(root).unwrap())
            } else {
                link
            };
            symlink(link, target).map_err(|e| e.to_string())?;
        } else if metadata.is_dir() {
            fs::create_dir(&target).map_err(|e| e.to_string())?;
            fs::set_permissions(&target, fs::Permissions::from_mode(0o700))
                .map_err(|e| e.to_string())?;
            copy_directory(root, &path, &target, cache, depth + 1, budget, private)?;
        } else if metadata.is_file() {
            let remaining = CODE_BOX_SNAPSHOT_BYTES.saturating_sub(budget.0);
            if metadata.len() > remaining {
                return Err("Project snapshot exceeds the box copy limit.".into());
            }
            if !path
                .canonicalize()
                .map_err(|e| e.to_string())?
                .starts_with(root)
            {
                return Err("Project changed while preparing the box. Try again.".into());
            }
            let input = OpenOptions::new()
                .read(true)
                .custom_flags(libc::O_NOFOLLOW)
                .open(&path)
                .map_err(|e| e.to_string())?;
            if private.is_some() {
                let opened = input.metadata().map_err(|e| e.to_string())?;
                if !opened.is_file()
                    || opened.nlink() != 1
                    || opened.dev() != metadata.dev()
                    || opened.ino() != metadata.ino()
                {
                    return Err("Project changed while snapshotting".into());
                }
            }
            let mut output = OpenOptions::new()
                .write(true)
                .create_new(true)
                .mode(0o600 | (metadata.permissions().mode() & 0o111))
                .open(&target)
                .map_err(|e| e.to_string())?;
            let copied =
                io::copy(&mut input.take(remaining + 1), &mut output).map_err(|e| e.to_string())?;
            if copied > remaining {
                return Err("Project snapshot exceeds the box copy limit.".into());
            }
            budget.0 += copied;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    };
    #[test]
    fn changing_parent_symlinks_cannot_copy_files_outside_project() {
        let fixture = std::env::temp_dir().join(format!("apex-copy-race-{}", uuid::Uuid::new_v4()));
        let source = fixture.join("project");
        let outside = fixture.join("outside");
        fs::create_dir_all(source.join("child")).unwrap();
        fs::create_dir(&outside).unwrap();
        fs::write(source.join("child/payload"), "PROJECT").unwrap();
        fs::write(outside.join("payload"), "OUTSIDE_SECRET").unwrap();
        let done = Arc::new(AtomicBool::new(false));
        let stop = done.clone();
        let root = fixture.clone();
        let attacker = std::thread::spawn(move || {
            while !stop.load(Ordering::Acquire) {
                fs::rename(root.join("project/child"), root.join("held")).unwrap();
                symlink(root.join("outside"), root.join("project/child")).unwrap();
                std::thread::yield_now();
                fs::remove_file(root.join("project/child")).unwrap();
                fs::rename(root.join("held"), root.join("project/child")).unwrap();
            }
        });
        for i in 0..100 {
            let destination = fixture.join(format!("copy-{i}"));
            fs::create_dir(&destination).unwrap();
            let _ = copy_project(&source, &destination, &fixture.join("cache"));
            // Do not follow intentionally preserved symlinks while checking copied data.
            if fs::symlink_metadata(destination.join("child")).is_ok_and(|m| m.is_dir()) {
                if let Ok(bytes) = fs::read(destination.join("child/payload")) {
                    assert_ne!(bytes, b"OUTSIDE_SECRET");
                }
            }
        }
        done.store(true, Ordering::Release);
        attacker.join().unwrap();
        fs::remove_dir_all(fixture).unwrap();
    }
}

/// Agent-only snapshot: never copy secrets, private app data, symlinks or hardlinks.
pub fn copy_agent_project(
    source: &Path,
    destination: &Path,
    cache: &Path,
    private: &[PathBuf],
) -> Result<(), String> {
    let root = source.canonicalize().map_err(|e| e.to_string())?;
    if root != source || !root.is_dir() || agent_protected(&root, private) {
        return Err("Invalid agent snapshot root".into());
    }
    copy_directory(
        &root,
        &root,
        destination,
        cache,
        0,
        &mut (0, 0),
        Some(private),
    )
}
fn agent_protected(path: &Path, private: &[PathBuf]) -> bool {
    use crate::config::{AGENT_PROTECTED_NAMES, AGENT_PROTECTED_SUFFIXES};
    private.iter().any(|p| path.starts_with(p))
        || path.components().any(|p| {
            let n = p.as_os_str().to_string_lossy().to_lowercase();
            AGENT_PROTECTED_NAMES.contains(&n.as_str())
                || n.starts_with(".env.")
                || AGENT_PROTECTED_SUFFIXES.iter().any(|s| n.ends_with(s))
        })
}
