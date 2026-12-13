// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Rust xác nhận các bản sao còn có thể khôi phục ===
import {useEffect, useState} from 'react';
import {recoverableChatDeletions, undoChatDeletion} from '../../api/chat.api';
import type {ChatDeletionUndo, ChatPageContext} from '../../config/chat.config';
import type {AgentActivity} from '../../config/chatApi.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Trạng thái hoàn tác thuộc phiên đang mở ===
interface UndoState {
  sessionId?: string;
  available: ReadonlySet<string>;
  restored: ReadonlySet<string>;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

function isDeletion(activity: AgentActivity): boolean {
  return activity.preview.name === 'delete_file' && activity.status === 'succeeded';
}

export function useChatDeletionUndo({session, partial}: Pick<ChatPageContext, 'session' | 'partial'>): ChatDeletionUndo {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chỉ hiển thị ID bản sao đến từ backend ===
  const [state, setState] = useState<UndoState>({available: EMPTY_IDS, restored: EMPTY_IDS});
  const sessionId = session?.id;
  const projectId = session?.folderId;
  const deletionIds = [...(session?.messages.flatMap(message => message.activities ?? []) ?? []), ...(partial?.activities ?? [])]
    .filter(isDeletion).map(activity => activity.id).join(',');

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Tra bản sao khi lịch sử có thêm lần xóa hoặc cửa sổ nhận focus ===
  useEffect(() => {
    if (!sessionId || !deletionIds) return;
    let disposed = false;
    let sequence = 0;
    const refresh = async () => {
      const request = ++sequence;
      const ids = await recoverableChatDeletions(sessionId).catch(() => []);
      if (!disposed && request === sequence) {
        setState(previous => {
          const restored = previous.sessionId === sessionId ? previous.restored : EMPTY_IDS;
          return {sessionId, available: new Set(ids.filter(id => !restored.has(id))), restored};
        });
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      disposed = true;
      window.removeEventListener('focus', refresh);
    };
  }, [sessionId, projectId, deletionIds]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chuyển ID thao tác cho Rust và cập nhật thẻ sau khi khôi phục ===
  async function restore(activityId: string) {
    if (!sessionId) return;
    await undoChatDeletion(sessionId, activityId);
    setState(previous => {
      if (previous.sessionId !== sessionId) return previous;
      const available = new Set(previous.available);
      available.delete(activityId);
      return {...previous, available, restored: new Set([...previous.restored, activityId])};
    });
  }

  return {
    available: state.sessionId === sessionId && deletionIds ? state.available : EMPTY_IDS,
    restored: state.sessionId === sessionId ? state.restored : EMPTY_IDS,
    restore,
  };
}
