// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối dự án và cây tại core, không đặt nghiệp vụ trong layout ===
import { useEffect, useRef, useState } from 'react';
import type { DirectorySelection } from '../../config/folder.config';
import { persistStorageMutation } from '../services/sessionPersistence.service';
import { useChatSessions } from './useChatSessions.hook';
import { useWorkspaceFolder } from './useWorkspaceFolder.hook';

export function useProjectWorkspace() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Dữ liệu phiên/dự án và cây dùng chung trong layout ===
  const chat = useChatSessions();
  const [storageError, setStorageError] = useState<string | null>(null);
  const workspace = useWorkspaceFolder();

  const previousFolders = useRef(chat.folders);
  useEffect(() => {
    for (const folder of previousFolders.current) {
      if (!chat.folders.some(item => item.id === folder.id)) workspace.forgetProject(folder.id);
    }
    previousFolders.current = chat.folders;
  }, [chat.folders]);

  const sessionProjectId = chat.sessions.find(session => session.id === chat.activeSessionId)?.folderId ?? null;
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Khôi phục/chuyển dự án theo phiên, kể cả khi chuyển nhóm hoặc xóa phiên ===
  useEffect(() => {
    if (!chat.storageLoading) showSessionProject(sessionProjectId);
  }, [chat.activeSessionId, sessionProjectId, chat.storageLoading]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Tạo tên dự án và gắn thư mục trong một thao tác xác nhận ===
  // Không tạo dự án nếu tên trống; ID mới liên kết chính xác với cây đã chọn.
  function createProject(title: string, selection: DirectorySelection, placement: 'default' | 'draft' = 'default') {
    const id = chat.createFolder(title);
    if (!id) return false;
    workspace.openFolder(id, selection);
    const current = chat.sessions.find(session => session.id === chat.activeSessionId);
    const attachToCurrent = current && (placement === 'draft'
      ? current.messages.length === 0 && !chat.runningSessionIds.has(current.id)
      : !current.folderId);
    if (current && attachToCurrent) chat.moveSession(current.id, id);
    else chat.createSession(id);
    if (typeof window !== 'undefined' && window.desktop?.saveProject) {
      void persistStorageMutation(`project-create:${id}`, () => window.desktop!.saveProject!({id, title:title.trim(), workspaceId:selection.workspaceId})).catch(error => setStorageError(error instanceof Error ? error.message : String(error)));
    }
    return true;
  }

  // Tạo/chọn phiên đổi cây ngay trong cùng thao tác, không chờ effect mới bỏ cây cũ.
  function showSessionProject(projectId: string | null) {
    workspace.closeProject();
    if (projectId) workspace.openProject(projectId);
  }
  function createSession(projectId: string | null = null) {
    showSessionProject(projectId);
    return chat.createSession(projectId);
  }
  function selectSession(id: string) {
    const session = chat.sessions.find(item => item.id === id);
    if (!session) return;
    showSessionProject(session.folderId ?? null);
    chat.selectSession(id);
  }
  return { chat: {...chat, createSession, selectSession}, workspace, createProject, storageError };
}
