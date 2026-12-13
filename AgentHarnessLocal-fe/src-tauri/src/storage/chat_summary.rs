// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Lưu tóm tắt theo phiên trong chỉ mục SQLite ===
use super::{error, valid_id, Store};
use rusqlite::{params, OptionalExtension};

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Phạm vi lịch sử đã thu gọn ===
pub(crate) struct ChatSummary {
    pub covered: usize,
    pub digest: String,
    pub text: String,
}

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Tách bản tóm tắt khỏi lịch sử gốc ===
impl Store {
    pub(crate) fn load_chat_summary(&self, id: &str) -> Result<Option<ChatSummary>, String> {
        valid_id(id)?;
        self.lock()?
            .query_row(
                "SELECT covered,digest,text FROM chat_summaries WHERE session_id=?1",
                [id],
                |row| {
                    Ok(ChatSummary {
                        covered: row.get(0)?,
                        digest: row.get(1)?,
                        text: row.get(2)?,
                    })
                },
            )
            .optional()
            .map_err(error)
    }

    // Chỉ ghi khi dữ liệu nguồn vẫn là thế hệ đã được đọc để tóm tắt.
    pub(crate) fn save_chat_summary(
        &self,
        id: &str,
        generation: i64,
        summary: &ChatSummary,
    ) -> Result<(), String> {
        valid_id(id)?;
        let written = self
            .lock()?
            .execute(
                "INSERT INTO chat_summaries(session_id,covered,digest,text)
             SELECT id,?3,?4,?5 FROM sessions WHERE id=?1 AND generation=?2 AND deleted=0
             ON CONFLICT(session_id) DO UPDATE SET
                covered=excluded.covered,digest=excluded.digest,text=excluded.text",
                params![
                    id,
                    generation,
                    summary.covered,
                    summary.digest,
                    summary.text
                ],
            )
            .map_err(error)?;
        if written == 0 {
            return Err("The chat changed while compacting its context.".into());
        }
        Ok(())
    }
}
