import type {ChatChangeSelection} from './agentActivity.config';
import type {CodeRunHandle,StoredCodeRun} from './codeRun.config';
import type {AgentActivity,ChatPartial,ModelStep,PromptDocument} from './chatApi.config';
import type {OpenProjectSource, ProjectAnalysis} from './projectAnalysis.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu FE của panel; core/hooks/useChatSessions.hook.ts quản lý thao tác ===
export interface ChatSession {
  revision?: number;
  codeRuns?:StoredCodeRun[];
  id: string;
  title: string;
  titleMode?: 'auto' | 'custom';
  folderId: string | null;
  pinned: boolean;
  archived?: boolean;
  draft: string;
  codeMode?: boolean;
  approvalMode: ApprovalMode;
  modelId: string | null;
  thinking?: boolean;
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
  modelSteps?:ModelStep[];
  promptDocuments?:PromptDocument[];
  activities?:AgentActivity[];
  projectAnalysis?: ProjectAnalysis;
  id: string;
  role: 'user' | 'assistant';
  content: string;
  codeMode?: boolean;
  createdAt?:number;
  attachments?: ChatAttachment[];
  modelId?:string;
  modelName?:string;
  interrupted?:boolean;
  requestId?:string;
  streamSequence?:number;
  activityMs?:number;
  thinkingMs?:number;
  thinking?:string;
}

export interface ChatModel {
  id: string;
  name: string;
  thinking?: boolean;
  provider?: string;
  unavailableReason?: string;
}

export interface ChatDeletionUndo {
  available: ReadonlySet<string>;
  restored: ReadonlySet<string>;
  restore: (activityId: string) => Promise<void>;
}

export interface ChatPageContext {
  undo?: ChatDeletionUndo;
  onOpenProjectSource?: OpenProjectSource;
  onReviewChanges?: (selection: ChatChangeSelection) => void;
  onRespondApproval?:(activityId:string,allow:boolean)=>Promise<void>;
  loading?: boolean;
  sending?:boolean;
  partial?:ChatPartial;
  replacingId?:string;
  requestError?:string;
  requestErrorCode?:string;
  onDismissRequestError?:(code:string)=>void;
  onStop?:()=>void;
  onRetry?:()=>void;
  onContinue?:()=>void;
  onRunCode?:(code:string,language:string)=>Promise<CodeRunHandle>;
  onCopyCode?:(text:string)=>Promise<void>;
  onCopyMessage?:(messageId:string)=>Promise<void>;
  defaultApprovalMode?: ApprovalMode;
  defaultModelId?:string|null;
  projectName?: string;
  session: ChatSession | null;
  models: readonly ChatModel[];
  onDraftChange: (value: string) => void;
  onCodeModeChange: (value: boolean) => void;
  onApprovalChange: (mode: ApprovalMode) => void;
  onModelChange: (modelId: string) => void;
  onThinkingChange: (value: boolean) => void;
  onManageModels?:()=>void;
  onReconnectModel?:()=>void;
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

export const CHAT_SCROLL_END_TOLERANCE=1;
export const CHAT_SCROLL_JUMP_THRESHOLD = 96;
export const CHAT_QUESTION_PREVIEW_LENGTH = 120;
