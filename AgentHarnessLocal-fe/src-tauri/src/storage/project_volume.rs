// Khôi phục ổ của dự án từ đường dẫn đã được native xác nhận. Renderer chỉ gửi ID dự án.
use super::{error, valid_id, Store};
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
};

const DRIVE: &str = "Project drive unavailable. Connect or mount the drive and try again.";
const FOLDER: &str = "Project folder not found. Check its location and try again.";

fn mount_path(root: &Path) -> Option<PathBuf> {
    let user = std::env::var_os("USER")?;
    if user.is_empty() || user.as_encoded_bytes().contains(&b'/') {
        return None;
    }
    let base = Path::new("/run/media").join(user);
    match root.strip_prefix(&base).ok()?.components().next()? {
        std::path::Component::Normal(name) => Some(base.join(name)),
        _ => None,
    }
}

#[cfg(target_os = "linux")]
pub(super) fn uuid(root: &Path) -> Option<String> {
    use std::os::unix::fs::{FileTypeExt, MetadataExt};
    let mount = mount_path(root)?;
    let dev = fs::metadata(&mount).ok()?.dev();
    if fs::metadata(mount.parent()?).ok()?.dev() == dev {
        return None;
    }
    fs::read_dir("/dev/disk/by-uuid")
        .ok()?
        .flatten()
        .find_map(|entry| {
            let meta = fs::metadata(entry.path()).ok()?;
            (meta.file_type().is_block_device() && meta.rdev() == dev)
                .then(|| entry.file_name().into_string().ok())
                .flatten()
        })
}

#[cfg(not(target_os = "linux"))]
pub(super) fn uuid(_: &Path) -> Option<String> {
    None
}

fn mount_known_drive(id: &str) {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
        return;
    }
    let device = Path::new("/dev/disk/by-uuid").join(id);
    if !device.exists() {
        return;
    }
    // Lệnh chạy trong blocking worker, không hỏi mật khẩu hoặc thay đổi cấu hình khởi động.
    let _ = std::process::Command::new("/usr/bin/timeout")
        .args([
            "--kill-after=1s",
            "8s",
            "/usr/bin/udisksctl",
            "mount",
            "--no-user-interaction",
            "-b",
        ])
        .arg(device)
        .output();
}

fn ensure_drive(
    root: &Path,
    saved: Option<&str>,
    inspect: impl Fn(&Path) -> Option<String>,
    mount: impl FnOnce(&str),
) -> Result<(), String> {
    let Some(path) = mount_path(root) else {
        return Ok(());
    };
    if let Some(id) = saved {
        if !path.exists() && inspect(root).is_none() {
            mount(id);
        }
        if inspect(root).as_deref() != Some(id) {
            return Err(DRIVE.into());
        }
    } else if !path.exists() {
        return Err(DRIVE.into());
    }
    Ok(())
}

impl Store {
    // Bổ sung UUID cho dự án cũ khi ổ đã gắn. Không ghi đè UUID đã lưu.
    pub(crate) fn remember_project_volumes(&self) -> Result<(), String> {
        let rows = {
            let db = self.lock()?;
            super::read_json_rows(
                &db,
                "SELECT data FROM projects WHERE json_extract(data,'$._volumeUuid') IS NULL",
            )?
        };
        for row in rows {
            let Some(root) = row["rootPath"].as_str() else {
                continue;
            };
            if let Some(id) = uuid(Path::new(root)) {
                self.lock()?.execute("UPDATE projects SET data=json_set(data,'$._volumeUuid',?1)
                    WHERE id=?2 AND json_extract(data,'$.rootPath')=?3 AND json_extract(data,'$._volumeUuid') IS NULL",
                    rusqlite::params![id, row["id"].as_str(), root]).map_err(error)?;
            }
        }
        Ok(())
    }

    pub(crate) fn reopen_root(&self, id: &str) -> Result<PathBuf, String> {
        valid_id(id)?;
        let data: String = self
            .lock()?
            .query_row("SELECT data FROM projects WHERE id=?1", [id], |r| r.get(0))
            .map_err(error)?;
        let data: Value = serde_json::from_str(&data).map_err(error)?;
        let root = PathBuf::from(
            data["rootPath"]
                .as_str()
                .ok_or("Project has no saved root")?,
        );
        let saved = data["_volumeUuid"].as_str();
        ensure_drive(&root, saved, uuid, mount_known_drive)?;
        if !root.try_exists().map_err(error)? {
            return Err(FOLDER.into());
        }
        if saved.is_none() && mount_path(&root).is_some() {
            self.remember_project_volumes()?;
        }
        if self.get_project_root(id)? != root || fs::canonicalize(&root).map_err(error)? != root {
            return Err(FOLDER.into());
        }
        Ok(root)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    #[test]
    fn restores_only_the_saved_drive_and_rechecks_after_mount() {
        let root = Path::new("/run/media")
            .join(std::env::var_os("USER").unwrap())
            .join("apex-test-missing-drive/repo");
        let mounted = Cell::new(false);
        let inspect = |_: &Path| mounted.get().then(|| "known".to_owned());
        ensure_drive(&root, Some("known"), inspect, |id| {
            assert_eq!(id, "known");
            mounted.set(true);
        })
        .unwrap();
        assert!(mounted.get());
        assert!(ensure_drive(&root, Some("other"), inspect, |_| panic!()).is_err());
        assert!(ensure_drive(&root, None, |_| None, |_| panic!()).is_err());
        assert!(ensure_drive(&root, Some("known"), |_| None, |_| {}).is_err());
        ensure_drive(Path::new("/tmp/demo"), None, |_| None, |_| panic!()).unwrap();
    }
}
