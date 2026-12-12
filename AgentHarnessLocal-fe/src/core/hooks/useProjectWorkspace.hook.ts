// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối dự án và cây tại core, không đặt nghiệp vụ trong layout ===
import { useState } from 'react';
import type { DirectorySelection } from '../../config/folder.config';
import { persistStorageMutation } from '../services/sessionPersistence.service';
import { useChatSessions } from './useChatSessions.hook';
import { useWorkspaceFolder } from './useWorkspaceFolder.hook';

export function useProjectWorkspace() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Dữ liệu phiên/dự án và cây dùng chung trong layout ===
  const chat = useChatSessions();
  const [storageError, setStorageError] = useState<string | null>(null);
  const workspace = useWorkspaceFolder();

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Tạo tên dự án và gắn thư mục trong một thao tác xác nhận ===
  // Không tạo dự án nếu tên trống; ID mới liên kết chính xác với cây đã chọn.
  function createProject(title: string, selection: DirectorySelection) {
    const id = chat.createFolder(title);
    if (!id) return false;
    workspace.openFolder(id, selection);
    if (typeof window !== 'undefined' && window.desktop?.saveProject) {
      void persistStorageMutation(`project-create:${id}`, () => window.desktop!.saveProject!({id, title:title.trim(), workspaceId:selection.workspaceId})).catch(error => setStorageError(error instanceof Error ? error.message : String(error)));
    }
    return true;
  }

  return { chat, workspace, createProject, storageError };
}
