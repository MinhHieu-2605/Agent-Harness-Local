// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ Rust đọc key/kết nối của model đã cấu hình khi bắt đầu chat ===
use super::Store;
use crate::services::models::{
    chat_types::ChatEndpoint,
    types::{ConnectionConfig, ProbeError},
};
use rusqlite::OptionalExtension;
use serde_json::Value;
impl Store {
    // Chụp cấu hình tại lúc Send, tránh đổi endpoint giữa chừng khi cửa sổ khác sửa cài đặt.
    pub fn model_endpoint(&self, id: &str) -> Result<ChatEndpoint, ProbeError> {
        let connection = self.lock().map_err(|_| error())?;
        let data: Option<String> = connection
            .query_row("SELECT data FROM app_state WHERE id=1", [], |row| {
                row.get(0)
            })
            .optional()
            .map_err(|_| error())?;
        let value: Value = serde_json::from_str(&data.ok_or_else(error)?).map_err(|_| error())?;
        let catalog = value.pointer("/settings/modelCatalog").ok_or_else(error)?;
        let model = catalog
            .get("models")
            .and_then(Value::as_array)
            .and_then(|models| {
                models
                    .iter()
                    .find(|model| model.get("id").and_then(Value::as_str) == Some(id))
            })
            .ok_or_else(error)?;
        let server_id = model
            .get("connectionId")
            .and_then(Value::as_str)
            .ok_or_else(error)?;
        let server = catalog
            .get("connections")
            .and_then(Value::as_array)
            .and_then(|items| {
                items
                    .iter()
                    .find(|item| item.get("id").and_then(Value::as_str) == Some(server_id))
            })
            .ok_or_else(error)?;
        let connection: ConnectionConfig =
            serde_json::from_value(server.clone()).map_err(|_| error())?;
        Ok(ChatEndpoint {
            connection,
            model_id: model
                .get("modelId")
                .and_then(Value::as_str)
                .ok_or_else(error)?
                .into(),
            model_name: model
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("Model")
                .into(),
            supports_thinking: model.get("thinking").and_then(Value::as_bool) == Some(true),
        })
    }
}
fn error() -> ProbeError {
    ProbeError::new(
        "configuration",
        "Configure a valid model and API connection in Settings → Models.",
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn chat_model_configuration_resolves_exact_stored_id_without_exposing_credentials() {
        let path = std::env::temp_dir().join(format!("apex-chat-model-{}", uuid::Uuid::new_v4()));
        let store = Store::open(path.clone()).unwrap();
        store.save_state(json!({"settings":{"modelCatalog":{"connections":[{"id":"server","name":"Any vendor","protocol":"openai-compatible","baseUrl":"http://127.0.0.1:1234/v1","auth":"bearer","apiKey":"fixture-token"}],"models":[{"id":"configured","connectionId":"server","modelId":"vendor/Manual-ID:8b","name":"User display name","thinking":true}]}}})).unwrap();
        let value = store.model_endpoint("configured").unwrap();
        assert_eq!(value.model_id, "vendor/Manual-ID:8b");
        assert_eq!(value.model_name, "User display name");
        assert_eq!(value.connection.api_key, "fixture-token");
        assert!(value.supports_thinking);
        assert_eq!(
            store.model_endpoint("missing").err().unwrap().code,
            "configuration"
        );
        drop(store);
        std::fs::remove_dir_all(path).unwrap();
    }
}
