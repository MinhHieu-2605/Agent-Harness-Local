// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: State giao diện, dữ liệu qua props và vòng đời dialog dùng chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useId, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { UI_LOCALE } from '../../config/ui.config';
import type { ChatSession } from '../../config/chat.config';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Cửa sổ tìm kiếm chỉ nhận dữ liệu và callback ===
interface SearchSessionsDialogProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
}

interface SearchSessionResultProps {
  session: ChatSession;
  active: boolean;
  onSelect: (id: string) => void;
}

function SearchSessionResult({ session, active, onSelect }: SearchSessionResultProps) {
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chuyển ID được chọn lên cửa sổ tìm kiếm ===
  function handleSelect() { onSelect(session.id); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Kết quả chọn bằng chuột hoặc bàn phím ===
  return (
    <button type="button" className={`session-search-result ui-button-content${active ? ' is-active' : ''}`} onClick={handleSelect} aria-current={active ? 'true' : undefined}>
      <Icon name="new-chat" />
      <span>{session.title}</span>
    </button>
  );
}

export function SearchSessionsDialog({ sessions, activeSessionId, onSelect, onClose }: SearchSessionsDialogProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Từ khóa riêng của cửa sổ, tự xóa khi đóng ===
  const [search, setSearch] = useState('');
  const titleId = useId();
  const resultsId = useId();
  const dialogRef = useModalDialog();

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lọc theo tên, không ảnh hưởng danh sách phía sau ===
  const query = search.trim().toLocaleLowerCase(UI_LOCALE);
  const results = sessions.filter((session) => session.title.toLocaleLowerCase(UI_LOCALE).includes(query));
  const isEmpty = results.length === 0;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn phiên rồi đóng; Enter mở kết quả đầu tiên ===
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setSearch(event.target.value);
  }

  function handleSelectSession(id: string) {
    onSelect(id);
    onClose();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (results[0]) handleSelectSession(results[0].id);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Dialog giữa màn hình, hỗ trợ ESC và nút đóng ===
  return (
    <dialog ref={dialogRef} className="ui-dialog session-search-dialog" aria-labelledby={titleId} onCancel={onClose}>
      <header className="ui-dialog-heading">
        <h2 id={titleId}>{t("Search chats")}</h2>
        <button className="ui-icon-button" type="button" onClick={onClose} aria-label={t("Close search")}><Icon name="close" /></button>
      </header>
      <form className="session-search-form" onSubmit={handleSubmit}>
        <input className="ui-input" type="search" aria-label={t("Search chats by name")} aria-controls={resultsId} placeholder={t("Search chats by name…")} value={search} onChange={handleChange} autoFocus />
      </form>
      <div id={resultsId} className="session-search-results" aria-label={t("Chat search results")}>
        {isEmpty
          ? <p className="session-search-empty" role="status">{query ? t("No chats found") : t("No chats yet")}</p>
          : results.map((session) => <SearchSessionResult key={session.id} session={session} active={activeSessionId === session.id} onSelect={handleSelectSession} />)}
      </div>
    </dialog>
  );
}
