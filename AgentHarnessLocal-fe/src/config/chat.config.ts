// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu FE của panel; core/hooks/useChatSessions.hook.ts quản lý thao tác ===
export interface ChatSession {
  revision?: number;
  id: string;
  title: string;
  titleMode?: 'auto' | 'custom';
  folderId: string | null;
  pinned: boolean;
  archived?: boolean;
  draft: string;
  approvalMode: ApprovalMode;
  modelId: string | null;
  messages: ChatMessage[];
  attachments: ChatAttachment[];
}

export interface ChatFolder {
  id: string;
  title: string;
}

export const NEW_CHAT_TITLE = 'New chat';
export const MAX_CHAT_TITLE_LENGTH = 120;
export const AUTO_CHAT_TITLE_LENGTH = 60;


export type ApprovalMode = 'ask' | 'assisted' | 'full';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
}

export interface ChatModel {
  id: string;
  name: string;
}

export interface ChatPageContext {
  loading?: boolean;
  projectName?: string;
  session: ChatSession | null;
  models: readonly ChatModel[];
  onDraftChange: (value: string) => void;
  onApprovalChange: (mode: ApprovalMode) => void;
  onModelChange: (modelId: string) => void;
  onSend: () => void;
  onAddAttachments: (files: File[], kind: ChatAttachmentKind) => void;
  onRemoveAttachment: (id: string) => void;
}

export const DEFAULT_APPROVAL_MODE: ApprovalMode = 'ask';
export const APPROVAL_OPTIONS = [
  { id: 'ask', label: 'Ask for approval' },
  { id: 'assisted', label: 'Approve for me' },
  { id: 'full', label: 'Full access' },
] as const;

// Chỉ thêm mô hình khi có cấu hình kết nối thật; không hiển thị dữ liệu mẫu.
export const CHAT_MODELS: readonly ChatModel[] = [];


export type ChatAttachmentKind = 'file' | 'folder';
export interface ChatAttachment {
  id: string;
  name: string;
  kind: ChatAttachmentKind;
  files: File[];
}

// Tạm ẩn lưu trữ khỏi menu/sidebar; phần quản lý Settings triển khai sau.
export const CHAT_ARCHIVE_ENABLED = false;

export const CHAT_WELCOME_PROMPTS = [
  'What would you like to build{project}?',
  "Let's turn your ideas into code.",
  'Ready to build something together?',
] as const;
