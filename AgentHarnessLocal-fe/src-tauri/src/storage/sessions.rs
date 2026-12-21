// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Ghi nội dung phiên nguyên tử và chỉ mục giao dịch ===
use super::{error, metadata, record_id, valid_id, Store, MAX_SESSION_BODY_BYTES};
use rusqlite::{params, OptionalExtension, TransactionBehavior};
use serde_json::Value;
use std::{
    fs::{self, File, OpenOptions},
    io::Write,
};

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Tuần tự hóa thao tác phiên và chống hồi sinh phiên đã xóa ===
impl Store {
    // Giữ nguyên tệp lịch sử. Bỏ liên kết đã xóa cả khi một cửa sổ lưu trễ.
    fn detach_deleted_project(tx: &rusqlite::Transaction<'_>, session: &mut Value) -> Result<(), String> {
        if let Some(id) = session["folderId"].as_str() {
            if tx.query_row("SELECT EXISTS(SELECT 1 FROM deleted_projects WHERE id=?1)", [id], |row| row.get::<_, bool>(0)).map_err(error)? {
                session["folderId"] = Value::Null;
            }
        }
        Ok(())
    }
    // Ghi thế hệ JSON mới trước khi chuyển con trỏ SQLite; bản trước luôn còn hợp lệ nếu bị gián đoạn.
    pub fn save_session(&self, mut session: Value) -> Result<(), String> {
        if session.get("approvalMode").is_some_and(|mode| {
            !mode
                .as_str()
                .is_some_and(|mode| crate::config::AGENT_APPROVAL_MODES.contains(&mode))
        }) {
            return Err("Invalid approval mode".into());
        }
        let expected_revision = session
            .get("expectedRevision")
            .map(|value| {
                value
                    .as_i64()
                    .filter(|revision| *revision >= 0)
                    .ok_or("Invalid expected session revision")
            })
            .transpose()?;
        if let Some(object) = session.as_object_mut() {
            object.remove("expectedRevision");
        }
        let revision = session
            .get("revision")
            .map(|value| {
                value
                    .as_i64()
                    .filter(|r| *r >= 0)
                    .ok_or("Invalid session revision")
            })
            .transpose()?;
        let mut connection = self.lock()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(error)?;
        Self::detach_deleted_project(&transaction, &mut session)?;
        let id = record_id(&session)?;
        let old: Option<(i64, Option<i64>, bool)> = transaction
            .query_row(
                "SELECT generation,revision,deleted FROM sessions WHERE id=?1",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()
            .map_err(error)?;
        if let Some((_, previous_revision, deleted)) = old {
            if deleted {
                return Err("Session has been deleted".into());
            }
            if let Some(previous) = previous_revision {
                if revision.is_none_or(|incoming| incoming <= previous) {
                    return Err("Stale session revision".into());
                }
            }
        }
        if let Some(expected) = expected_revision {
            let previous = old.and_then(|row| row.1).unwrap_or(0);
            if expected != previous {
                return Err(
                    "Session revision conflict: reload the latest session before saving".into(),
                );
            }
            let next = expected.checked_add(1).ok_or("Session revision overflow")?;
            if revision != Some(next) {
                return Err("Session revision must advance expectedRevision by one".into());
            }
        }
        let serialized = serde_json::to_vec(&session).map_err(error)?;
        if serialized.len() > MAX_SESSION_BODY_BYTES {
            return Err("Session exceeds the 96 MiB serialized body limit".into());
        }
        let generation = old
            .map_or(Some(1), |row| row.0.checked_add(1))
            .ok_or("Session generation overflow")?;
        let filename = format!("{id}-{generation}.json");
        let directory = self.directory.join("sessions");
        let temporary = directory.join(format!("{filename}.tmp"));
        let mut options = OpenOptions::new();
        options.create(true).truncate(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&temporary).map_err(error)?;
        file.write_all(&serialized).map_err(error)?;
        file.sync_all().map_err(error)?;
        fs::rename(&temporary, directory.join(&filename)).map_err(error)?;
        File::open(&directory)
            .and_then(|directory| directory.sync_all())
            .map_err(error)?;
        transaction.execute("INSERT INTO sessions(id,metadata,body_file,generation,revision,deleted)
            VALUES(?1,?2,?3,?4,?5,0) ON CONFLICT(id) DO UPDATE SET
            metadata=excluded.metadata,body_file=excluded.body_file,generation=excluded.generation,revision=excluded.revision",
            params![id, metadata(&session).to_string(), filename, generation, revision]).map_err(error)?;
        transaction.commit().map_err(error)?;
        // DELETE journal buộc commit đợi các giao dịch đọc cũ kết thúc.
        // Khóa ghi mới ngăn kết nối khác thay con trỏ trong lúc dọn thế hệ cũ.
        let cleanup = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(error)?;
        let current: Option<String> = cleanup
            .query_row("SELECT body_file FROM sessions WHERE id=?1", [id], |row| {
                row.get(0)
            })
            .map_err(error)?;
        self.remove_obsolete_bodies(id, current.as_deref())?;
        cleanup.commit().map_err(error)
    }
    // Chỉ tải nội dung của phiên được chọn; lỗi JSON không làm hỏng chỉ mục khởi động.
    pub fn load_session(&self, id: &str) -> Result<Value, String> {
        self.load_session_with_generation(id)
            .map(|(value, _)| value)
    }
    pub(crate) fn load_session_with_generation(&self, id: &str) -> Result<(Value, i64), String> {
        valid_id(id)?;
        let mut connection = self.lock()?;
        let transaction = connection.transaction().map_err(error)?;
        let (filename, generation): (String, i64) = transaction
            .query_row(
                "SELECT body_file,generation FROM sessions WHERE id=?1 AND deleted=0",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .map_err(error)?;
        if filename.contains('/') || filename.contains('\\') {
            return Err("Invalid body filename".into());
        }
        let body = fs::read(self.directory.join("sessions").join(filename)).map_err(error)?;
        let mut value: Value = serde_json::from_slice(&body).map_err(error)?;
        Self::detach_deleted_project(&transaction, &mut value)?;
        if record_id(&value)? != id {
            return Err("Session body ID mismatch".into());
        }
        transaction.commit().map_err(error)?;
        Ok((value, generation))
    }
    // Commit tombstone trước khi xóa tệp để autosave chậm không thể khôi phục phiên.
    pub fn delete_session(&self, id: &str) -> Result<(), String> {
        valid_id(id)?;
        let mut connection = self.lock()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(error)?;
        transaction
            .execute(
                "INSERT INTO sessions(id,metadata,deleted) VALUES(?1,'{}',1)
            ON CONFLICT(id) DO UPDATE SET deleted=1,body_file=NULL,metadata='{}'",
                [id],
            )
            .map_err(error)?;
        transaction.execute("DELETE FROM chat_summaries WHERE session_id=?1", [id]).map_err(error)?;
        transaction.commit().map_err(error)?;
        self.remove_obsolete_bodies(id, None)
    }
    fn remove_obsolete_bodies(&self, id: &str, current: Option<&str>) -> Result<(), String> {
        // Tombstone/chỉ mục là nguồn sự thật; chỉ dọn đúng thế hệ của ID này.
        let prefix = format!("{id}-");
        for entry in fs::read_dir(self.directory.join("sessions")).map_err(error)? {
            let entry = entry.map_err(error)?;
            let name = entry.file_name();
            let Some(name) = name.to_str() else { continue };
            if Some(name) == current {
                continue;
            }
            if name.strip_prefix(&prefix).is_some_and(|tail| {
                tail.strip_suffix(".json")
                    .or_else(|| tail.strip_suffix(".json.tmp"))
                    .is_some_and(|generation| {
                        !generation.is_empty() && generation.bytes().all(|b| b.is_ascii_digit())
                    })
            }) {
                fs::remove_file(entry.path()).map_err(error)?;
            }
        }
        Ok(())
    }
}
