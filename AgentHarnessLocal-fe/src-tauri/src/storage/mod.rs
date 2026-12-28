// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: SQLite giữ chỉ mục, tệp JSON giữ nội dung phiên ===
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Map, Value};
use std::{
    fs,
    path::PathBuf,
    sync::{Mutex, MutexGuard},
};
mod sessions;
mod project_volume;
mod models;
pub(crate) mod ssh;
mod chat_partial;
mod chat_summary;
pub(crate) use chat_summary::ChatSummary;
#[cfg(test)]
mod tests;

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Kho dữ liệu riêng của ứng dụng ===
/// Maximum serialized session JSON, including duplicated attachment data. A 24 MiB
/// attachment represented twice as base64 needs about 64 MiB plus its envelope.
pub const MAX_SESSION_BODY_BYTES: usize = 96 * 1024 * 1024;

pub struct Store {
    directory: PathBuf,
    connection: Mutex<Connection>,
}
fn error(error: impl std::fmt::Display) -> String {
    error.to_string()
}
fn valid_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 128
        || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
    {
        return Err("Invalid record ID".into());
    }
    Ok(())
}
fn record_id(value: &Value) -> Result<&str, String> {
    let id = value
        .get("id")
        .and_then(Value::as_str)
        .ok_or("Record ID required")?;
    valid_id(id)?;
    Ok(id)
}
fn metadata(value: &Value) -> Value {
    let mut result = Map::new();
    for key in [
        "id",
        "title",
        "titleMode",
        "folderId",
        "projectId",
        "pinned",
        "archived",
        "approvalMode",
        "modelId",
        "thinking",
        "codeMode",
        "createdAt",
        "updatedAt",
        "revision",
    ] {
        if let Some(field) = value.get(key) {
            result.insert(key.into(), field.clone());
        }
    }
    Value::Object(result)
}

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Mở kho và đọc trạng thái khởi động gọn nhẹ ===
impl Store {
    pub(crate) fn private_directory(&self) -> &std::path::Path { &self.directory }
    // Tạo hoặc mở chỉ mục bền vững, giữ tương thích qua các lần cập nhật ứng dụng.
    pub fn open(directory: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(directory.join("sessions")).map_err(error)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&directory, fs::Permissions::from_mode(0o700)).map_err(error)?;
            fs::set_permissions(
                directory.join("sessions"),
                fs::Permissions::from_mode(0o700),
            )
            .map_err(error)?;
        }
        let connection = Connection::open(directory.join("index.sqlite")).map_err(error)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(
                directory.join("index.sqlite"),
                fs::Permissions::from_mode(0o600),
            )
            .map_err(error)?;
        }
        connection
            .busy_timeout(std::time::Duration::from_secs(10))
            .map_err(error)?;
        let schema: i64 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .map_err(error)?;
        if schema > 1 {
            return Err(
                "This data was created by a newer app version. Update the app before opening it."
                    .into(),
            );
        }
        connection.execute_batch("PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY, metadata TEXT NOT NULL, body_file TEXT,
                generation INTEGER NOT NULL DEFAULT 0, revision INTEGER,
                deleted INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS chat_summaries (
                session_id TEXT PRIMARY KEY, covered INTEGER NOT NULL,
                digest TEXT NOT NULL, text TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS deleted_projects (id TEXT PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS ssh_profiles (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, host TEXT NOT NULL, username TEXT NOT NULL,
                port INTEGER NOT NULL, UNIQUE(host, username, port));
            CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
            ").map_err(error)?;
        if schema == 0 {
            connection
                .pragma_update(None, "user_version", 1)
                .map_err(error)?;
        }
        Ok(Self {
            directory,
            connection: Mutex::new(connection),
        })
    }
    fn lock(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.connection
            .lock()
            .map_err(|_| "Storage lock poisoned".into())
    }
    pub fn ui_settings(&self) -> Result<Value,String> {
        let connection=self.lock()?;
        let data: Option<String>=connection.query_row("SELECT data FROM app_state WHERE id=1",[],|row|row.get(0)).optional().map_err(error)?;
        let value: Value=data.map(|text|serde_json::from_str(&text)).transpose().map_err(error)?.unwrap_or_else(||json!({}));
        let mut settings=serde_json::Map::new();
        for key in [
            "theme", "language", "dayStart", "nightStart", "frameRate", "motion", "uiFont",
            "uiFontSize", "lightPalette", "darkPalette", "browserBookmarks", "allowBackgroundRunning",
            "sshBackground", "memoryCardColor", "memoryStoreCardColor", "memoryBeforeColor",
            "memoryAfterColor", "executionBeforeColor", "executionAfterColor", "memoryOverlay",
            "executionMemoryOverlay", "memoryStoreAutoContrast", "executionMemoryAutoContrast",
            "memoryStoreJsonFormat", "executionMemoryJsonFormat",
        ] {if let Some(item)=value.get("settings").and_then(|settings|settings.get(key)){settings.insert(key.into(),item.clone());}}
        Ok(Value::Object(settings))
    }
    pub(crate) fn model_timeout_seconds(&self) -> Result<Option<u32>, String> {
        let connection = self.lock()?;
        Ok(connection
            .query_row(
                "SELECT CASE WHEN json_type(data, '$.settings.modelTimeoutSeconds') IS NULL
                    THEN json_extract(data, '$.settings.colabModelTimeoutSeconds')
                    ELSE json_extract(data, '$.settings.modelTimeoutSeconds')
                 END FROM app_state WHERE id=1",
                [],
                |row| row.get::<_, Option<u32>>(0),
            )
            .optional()
            .map_err(error)?
            .flatten())
    }
    pub(crate) fn uses_history_store(&self) -> Result<bool, String> {
        Ok(self.lock()?.query_row(
            "SELECT json_extract(data, '$.settings.historyMemoryMode') = 'store' FROM app_state WHERE id=1",
            [],
            |row| row.get::<_, Option<bool>>(0),
        ).optional().map_err(error)?.flatten().unwrap_or(false))
    }

    pub(crate) fn tool_call_limit(&self) -> Result<Option<u32>, String> {
        Ok(self.lock()?.query_row(
            "SELECT json_extract(data, '$.settings.toolCallLimit') FROM app_state WHERE id=1",
            [],
            |row| row.get::<_, Option<u32>>(0),
        ).optional().map_err(error)?.flatten())
    }

    // Chỉ đọc metadata từ SQLite; không mở bất kỳ nội dung phiên nào khi khởi động.
    pub fn bootstrap(&self) -> Result<Value, String> {
        let connection = self.lock()?;
        let sessions = read_json_rows(
            &connection,
            "SELECT metadata FROM sessions WHERE deleted=0 ORDER BY rowid DESC",
        )?;
        let mut folders = read_json_rows(&connection, "SELECT data FROM projects ORDER BY rowid")?;
        for folder in &mut folders {if let Some(object)=folder.as_object_mut() {object.remove("_permissionGeneration");object.remove("_volumeUuid");}}
        let state: Option<String> = connection
            .query_row("SELECT data FROM app_state WHERE id=1", [], |r| r.get(0))
            .optional()
            .map_err(error)?;
        let state: Value = state
            .map(|s| serde_json::from_str(&s))
            .transpose()
            .map_err(error)?
            .unwrap_or_else(|| json!({}));
        let active_session = active_id(&state, "activeSessionId", &sessions);
        let active_project = active_id(&state, "activeProjectId", &folders);
        Ok(
            json!({"folders": folders, "sessions": sessions, "activeSessionId": active_session,
            "activeProjectId": active_project, "settings": state.get("settings").cloned().unwrap_or_else(|| json!({}))}),
        )
    }
    // Lưu dự án đã được lớp command kiểm tra quyền truy cập thư mục.
    pub fn save_project(&self, project: Value) -> Result<(), String> {
        let id = record_id(&project)?;
        if !project.get("title").is_some_and(Value::is_string) {
            return Err("Project title required".into());
        }
        let mut connection = self.lock()?;
        let transaction = connection
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(error)?;
        if transaction.query_row("SELECT EXISTS(SELECT 1 FROM deleted_projects WHERE id=?1)", [id], |row| row.get::<_, bool>(0)).map_err(error)? {
            return Err("Project has been deleted".into());
        }
        let old: Option<String> = transaction
            .query_row("SELECT data FROM projects WHERE id=?1", [id], |r| r.get(0))
            .optional()
            .map_err(error)?;
        let mut data = json!({"id": id, "title": project["title"], "_permissionGeneration":uuid::Uuid::new_v4().to_string()});
        if let Some(root) = project.get("rootPath") {
            let root = root
                .as_str()
                .filter(|s| !s.is_empty())
                .ok_or("Invalid project root")?;
            if !PathBuf::from(root).is_absolute() {
                return Err("Project root must be absolute".into());
            }
            if let Some(uuid) = project_volume::uuid(std::path::Path::new(root)) {
                data["_volumeUuid"] = json!(uuid);
            }
            data["rootPath"] = json!(root);
        } else if let Some(old) = old {
            let old: Value = serde_json::from_str(&old).map_err(error)?;
            if let Some(uuid) = old.get("_volumeUuid") {
                data["_volumeUuid"] = uuid.clone();
            }
            if let Some(root) = old.get("rootPath") {
                data["rootPath"] = root.clone();
            }
        }
        transaction.execute("INSERT INTO projects(id,data) VALUES(?1,?2) ON CONFLICT(id) DO UPDATE SET data=excluded.data", params![id, data.to_string()]).map_err(error)?;
        transaction.commit().map_err(error)
    }
    // Xóa liên kết dự án mà không đụng tới tệp nguồn của người dùng.
    pub fn delete_project(&self, id: &str) -> Result<(), String> {
        valid_id(id)?;
        let mut connection = self.lock()?;
        let tx = connection.transaction().map_err(error)?;
        if tx.execute("DELETE FROM projects WHERE id=?1", [id]).map_err(error)? > 0 {
            // Chặn cửa sổ khác lưu lại tên hoặc liên kết cũ sau khi gỡ dự án.
            tx.execute("INSERT INTO deleted_projects(id) VALUES(?1)", [id]).map_err(error)?;
            tx.execute("UPDATE sessions SET metadata=json_set(metadata,'$.folderId',NULL)
                        WHERE deleted=0 AND json_extract(metadata,'$.folderId')=?1", [id]).map_err(error)?;
        }
        tx.commit().map_err(error)
    }
    // Lưu các tùy chọn và lựa chọn hiện tại, không nhận dữ liệu phiên từ trạng thái tổng.
    pub fn save_state(&self, state: Value) -> Result<(), String> {
        if !state.is_object() {
            return Err("State must be an object".into());
        }
        if let Some(mode) = state.get("settings").and_then(|settings| settings.get("defaultApprovalMode")) {
            serde_json::from_value::<crate::services::permissions::ApprovalMode>(mode.clone())
                .map_err(|_| "Invalid default approval mode".to_string())?;
        }
        if let Some(settings) = state.get("settings") {
            if let Some(value) = settings.get("sshBackground") {
                let preference: ssh::SshBackgroundPreference = serde_json::from_value(value.clone())
                    .map_err(|_| "Invalid SSH background preference".to_string())?;
                for id in preference.profile_ids { valid_id(&id)?; }
            }
            if settings.get("allowBackgroundRunning").is_some_and(|value| !value.is_boolean()) {
                return Err("Invalid background running preference".into());
            }
            if ["modelTimeoutSeconds", "colabModelTimeoutSeconds"].into_iter().filter_map(|key| settings.get(key)).any(|value| {
                !value.is_null() && !value.as_u64().is_some_and(|n| n > 0 && u32::try_from(n).is_ok())
            }) {
                return Err("Invalid model wait time".into());
            }
            if ["memoryOverlay", "executionMemoryOverlay"].iter().any(|key| {
                settings.get(*key).is_some_and(|value| !value.is_boolean())
            }) {
                return Err("Invalid memory overlay preference".into());
            }
            if ["memoryStoreAutoContrast", "executionMemoryAutoContrast"].iter().any(|key| {
                settings.get(*key).is_some_and(|value| !value.is_boolean())
            }) {
                return Err("Invalid memory contrast preference".into());
            }
            if ["memoryStoreJsonFormat", "executionMemoryJsonFormat"].iter().any(|key| {
                settings.get(*key).is_some_and(|value| !matches!(value.as_str(), Some("raw" | "pretty")))
            }) {
                return Err("Invalid memory JSON format".into());
            }
            if settings.get("historyMemoryMode").is_some_and(|value| {
                !matches!(value.as_str(), Some("traditional" | "store"))
            }) {
                return Err("Invalid history memory mode".into());
            }
            if settings.get("toolCallLimit").is_some_and(|value| {
                !value.is_null() && !value.as_u64().is_some_and(|n| n > 0 && u32::try_from(n).is_ok())
            }) {
                return Err("Invalid tool call limit".into());
            }
            if settings.get("uiFont").is_some_and(|value| {
                !matches!(value.as_str(), Some("inter" | "system" | "noto-sans" | "liberation-sans" | "dejavu-serif"))
            }) {
                return Err("Invalid interface font".into());
            }
            if settings.get("uiFontSize").is_some_and(|value| {
                !matches!(value.as_u64(), Some(12 | 14 | 16 | 18))
            }) {
                return Err("Invalid interface font size".into());
            }
        }
        for key in ["lightPalette", "darkPalette"] {
            if let Some(value) = state.get("settings").and_then(|settings| settings.get(key)) {
                if !value.is_null() && !value.as_object().is_some_and(|palette| {
                    palette.len() == 3 && ["background", "primary", "accent"].iter()
                        .all(|key| palette.get(*key).is_some_and(valid_hex_color))
                }) {
                    return Err("Invalid interface palette".into());
                }
            }
        }
        for key in ["diffAddColor", "diffRemoveColor", "xmlTagColor", "memoryCardColor", "memoryStoreCardColor", "memoryBeforeColor", "memoryAfterColor", "executionBeforeColor", "executionAfterColor"] {
            if let Some(value) = state.get("settings").and_then(|settings| settings.get(key)) {
                if !value.is_null() && !valid_hex_color(value) {
                    return Err("Invalid code color".into());
                }
            }
        }
        let mut connection = self.lock()?;
        let transaction = connection
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(error)?;
        let previous: Option<String> = transaction
            .query_row("SELECT data FROM app_state WHERE id=1", [], |row| {
                row.get(0)
            })
            .optional()
            .map_err(error)?;
        let previous: Value = previous
            .map(|text| serde_json::from_str(&text))
            .transpose()
            .map_err(error)?
            .unwrap_or_else(|| json!({}));
        let mut data = previous.as_object().cloned().ok_or("Invalid saved state")?;
        for key in ["activeSessionId", "activeProjectId"] {
            if let Some(value) = state.get(key) {
                if !value.is_null() {
                    valid_id(value.as_str().ok_or("Invalid active ID")?)?;
                }
                data.insert(key.into(), value.clone());
            }
        }
        if let Some(settings) = state.get("settings") {
            if !settings.is_object() {
                return Err("Settings must be an object".into());
            }
            let mut merged = data
                .get("settings")
                .and_then(Value::as_object)
                .cloned()
                .unwrap_or_default();
            merged.extend(
                settings
                    .as_object()
                    .ok_or("Settings must be an object")?
                    .clone(),
            );
            data.insert("settings".into(), Value::Object(merged));
        }
        transaction.execute("INSERT INTO app_state(id,data) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET data=excluded.data", [Value::Object(data).to_string()]).map_err(error)?;
        transaction.commit().map_err(error)
    }
    // Chỉ trả thư mục gốc đã lưu cho dự án đã biết.
    pub(crate) fn project_title(&self, id: &str) -> Result<String, String> {
        valid_id(id)?;
        self.lock()?.query_row(
            "SELECT json_extract(data, '$.title') FROM projects WHERE id=?1",
            [id], |row| row.get(0),
        ).map_err(error)
    }

    pub fn get_project_root(&self, id: &str) -> Result<PathBuf, String> {
        self.get_project_scope(id).map(|(root,_)|root)
    }
    pub(crate) fn get_project_scope(&self, id: &str) -> Result<(PathBuf,String), String> {
        valid_id(id)?;
        let data: String = self
            .lock()?
            .query_row("SELECT data FROM projects WHERE id=?1", [id], |r| r.get(0))
            .map_err(error)?;
        let data: Value = serde_json::from_str(&data).map_err(error)?;
        let root=data.get("rootPath").and_then(Value::as_str).map(PathBuf::from).ok_or("Project has no saved root")?;
        let generation=match data.get("_permissionGeneration") {None=>String::new(),Some(value)=>value.as_str().ok_or("Invalid project generation")?.to_owned()};
        Ok((root,generation))
    }
}
fn valid_hex_color(value: &Value) -> bool {
    value.as_str().and_then(|color| color.strip_prefix('#'))
        .is_some_and(|hex| hex.len() == 6 && hex.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

fn read_json_rows(connection: &Connection, sql: &str) -> Result<Vec<Value>, String> {
    let mut statement = connection.prepare(sql).map_err(error)?;
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(error)?;
    rows.map(|row| serde_json::from_str(&row.map_err(error)?).map_err(error))
        .collect()
}
fn active_id(state: &Value, key: &str, records: &[Value]) -> Value {
    state
        .get(key)
        .filter(|id| id.is_string() && records.iter().any(|record| record.get("id") == Some(*id)))
        .cloned()
        .unwrap_or(Value::Null)
}
