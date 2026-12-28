import { ChatRunningIcon, SelectChatsIcon } from './ChatStatusIcons';
import { WebLayoutIcon } from './WebLayoutIcon';
import { ServerStackIcon } from './ServerStackIcon';
import {PlayIcon} from './PlayIcon';
import {StopIcon} from './StopIcon';
import {EyeIcon} from './EyeIcon';
import {EyeOffIcon} from './EyeOffIcon';
// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Các component icon công cụ độc lập ===
import { TerminalIcon } from './TerminalIcon';
import { BookmarkIcon } from './BookmarkIcon';
import { OpenWindowIcon } from './OpenWindowIcon';
import { FolderMinusIcon } from './FolderMinusIcon';
import { RestoreIcon } from './RestoreIcon';
import { ArchiveIcon } from './ArchiveIcon';
import { WindowIcon } from './WindowIcon';
import { CopyIcon } from './CopyIcon';
import { BranchIcon } from './BranchIcon';
import { ModelPreviewIcon } from './ModelPreviewIcon';
import { NewChatIcon } from './NewChatIcon';
import { SearchIcon } from './SearchIcon';
import { PinIcon } from './PinIcon';
import { FolderIcon } from './FolderIcon';
import { FolderOpenIcon } from './FolderOpenIcon';
import { FolderPlusIcon } from './FolderPlusIcon';
import { ChevronIcon } from './ChevronIcon';
import { HistoryIcon } from './HistoryIcon';
import { MoreIcon } from './MoreIcon';
import { EditIcon } from './EditIcon';
import { CloseIcon } from './CloseIcon';
import { SortIcon } from './SortIcon';
import { FileIcon } from './FileIcon';
import { CodeFileIcon } from './CodeFileIcon';
import { LanguageIcon } from './LanguageIcon';
import { CheckIcon } from './CheckIcon';
import { TrashIcon } from './TrashIcon';
import { ShieldIcon } from './ShieldIcon';
import { SendIcon } from './SendIcon';
import { SparklesIcon } from './SparklesIcon';
import { WarningIcon } from './WarningIcon';
import { WebFetchIcon } from './WebFetchIcon';
import { HttpResponseIcon } from './HttpResponseIcon';
import { ResponseBodyIcon } from './ResponseBodyIcon';
import { ToolOutputIcon } from './ToolOutputIcon';
import { LinkIcon } from './LinkIcon';
import { MemoryIcon } from './MemoryIcon';
import { ExecutionMemoryIcon } from './ExecutionMemoryIcon';
import { PanelRightIcon } from './PanelRightIcon';
import { PlusIcon } from './PlusIcon';

import { MinimizeWindowIcon } from './MinimizeWindowIcon';

import { MaximizeWindowIcon } from './MaximizeWindowIcon';

import { RestoreWindowIcon } from './RestoreWindowIcon';

import { RefreshIcon } from './RefreshIcon';

import { ArrowIcon } from './ArrowIcon';
import { StarIcon } from './StarIcon';
import { SaveIcon } from './SaveIcon';

import { InfoIcon } from './InfoIcon';
import { DeviceStorageIcon } from './DeviceStorageIcon';
import { KeyboardIcon } from './KeyboardIcon';
import { SunIcon } from './SunIcon';
import { PaletteIcon } from './PaletteIcon';
import { ChipIcon } from './ChipIcon';
import { NotebookIcon } from './NotebookIcon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: ID ổn định để giao diện tra đúng component ===
export const TOOL_ICONS = {
  'select-chats': { id: 'select-chats', component: SelectChatsIcon },
  'chat-running': { id: 'chat-running', component: ChatRunningIcon },
  'info': { id: 'info', component: InfoIcon },
  'device-storage': { id: 'device-storage', component: DeviceStorageIcon },
  'keyboard': { id: 'keyboard', component: KeyboardIcon },
  'sun': { id: 'sun', component: SunIcon },
  'palette': { id: 'palette', component: PaletteIcon },
  'chip': { id: 'chip', component: ChipIcon },
  'notebook': { id: 'notebook', component: NotebookIcon },
  'stop': {id:'stop',component:StopIcon},
  'eye': {id:'eye',component:EyeIcon},
  'eye-off': {id:'eye-off',component:EyeOffIcon},
  'terminal': { id: 'terminal', component: TerminalIcon },
  'bookmark': { id: 'bookmark', component: BookmarkIcon },
  'open-window': { id: 'open-window', component: OpenWindowIcon },
  'arrow': { id: 'arrow', component: ArrowIcon },
  'star': { id: 'star', component: StarIcon },
  'save': { id: 'save', component: SaveIcon },
  'refresh': { id: 'refresh', component: RefreshIcon },
  'window-restore': { id: 'window-restore', component: RestoreWindowIcon },
  'window-maximize': { id: 'window-maximize', component: MaximizeWindowIcon },
  'window-minimize': { id: 'window-minimize', component: MinimizeWindowIcon },
  'folder-minus': { id: 'folder-minus', component: FolderMinusIcon },
  'restore': { id: 'restore', component: RestoreIcon },
  'archive': { id: 'archive', component: ArchiveIcon },
  'window': { id: 'window', component: WindowIcon },
  'play':{id:'play',component:PlayIcon},
  'copy': { id: 'copy', component: CopyIcon },
  'branch': { id: 'branch', component: BranchIcon },
  'web-fetch': { id: 'web-fetch', component: WebFetchIcon },
  'http-response': { id: 'http-response', component: HttpResponseIcon },
  'response-body': { id: 'response-body', component: ResponseBodyIcon },
  'tool-output': { id: 'tool-output', component: ToolOutputIcon },
  'link': { id: 'link', component: LinkIcon },
  'memory': { id: 'memory', component: MemoryIcon },
  'execution-memory': { id: 'execution-memory', component: ExecutionMemoryIcon },
  'panel-right': { id: 'panel-right', component: PanelRightIcon },
  'model-preview': { id: 'model-preview', component: ModelPreviewIcon },
  'new-chat': { id: 'new-chat', component: NewChatIcon },
  'search': { id: 'search', component: SearchIcon },
  'pin': { id: 'pin', component: PinIcon },
  'folder': { id: 'folder', component: FolderIcon },
  'folder-open': { id: 'folder-open', component: FolderOpenIcon },
  'folder-plus': { id: 'folder-plus', component: FolderPlusIcon },
  'chevron': { id: 'chevron', component: ChevronIcon },
  'history': { id: 'history', component: HistoryIcon },
  'more': { id: 'more', component: MoreIcon },
  'edit': { id: 'edit', component: EditIcon },
  'close': { id: 'close', component: CloseIcon },
  'sort': { id: 'sort', component: SortIcon },
  'file': { id: 'file', component: FileIcon },
  'web-layout': { id: 'web-layout', component: WebLayoutIcon },
  'server-stack': { id: 'server-stack', component: ServerStackIcon },
  'file-code': { id: 'file-code', component: CodeFileIcon },
  'language': { id: 'language', component: LanguageIcon },
  'check': { id: 'check', component: CheckIcon },
  'trash': { id: 'trash', component: TrashIcon },
  'shield': { id: 'shield', component: ShieldIcon },
  'send': { id: 'send', component: SendIcon },
  'sparkles': { id: 'sparkles', component: SparklesIcon },
  'warning': { id: 'warning', component: WarningIcon },
  'plus': { id: 'plus', component: PlusIcon },
} as const;
