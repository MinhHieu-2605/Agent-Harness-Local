// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: DTO tĩnh; tham chiếu kiểu cùng cấp không tạo phụ thuộc runtime ===
import type { ChatAttachment, ChatSession, ChatFolder } from './chat.config';
export interface StoredFile { name: string; type: string; lastModified: number; relativePath?: string; data: string; }
export interface StoredAttachment extends Omit<ChatAttachment, 'files'> { files: StoredFile[]; }
export interface StoredSession extends Omit<ChatSession, 'attachments' | 'messages'> {
  expectedRevision?: number;
  attachments: StoredAttachment[];
  messages: Array<Omit<ChatSession['messages'][number], 'attachments'> & { attachments?: StoredAttachment[] }>;
}
export type SessionMetadata = Omit<ChatSession, 'draft' | 'messages' | 'attachments'>;
export interface StorageBootstrap { folders: ChatFolder[]; sessions: SessionMetadata[]; activeSessionId: string | null; activeProjectId: string | null; settings: Record<string, unknown>; }
export interface StorageState { activeSessionId?: string | null; activeProjectId?: string | null; settings?: Record<string, unknown>; }

export const MAX_ATTACHMENT_BYTES = 24 * 1024 * 1024;
export const SESSION_SAVE_DELAY_MS = 300;
