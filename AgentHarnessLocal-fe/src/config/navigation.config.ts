// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Danh sách màn hình và biểu tượng điều hướng ===
export type IconName = 'web-layout' | 'server-stack' | 'colab' | 'notebook' | 'info' | 'device-storage' | 'keyboard' | 'sun' | 'palette' | 'chip' | 'play' | 'stop' | 'eye' | 'eye-off' | 'terminal' | 'bookmark' | 'open-window' | 'arrow' | 'star' | 'file-react' | 'file-typescript' | 'file-javascript' | 'file-python' | 'file-go' | 'file-rust' | 'file-html' | 'file-css' | 'file-sass' | 'file-vue' | 'file-svelte' | 'file-json' | 'file-markdown' | 'file-docker' | 'file-git' | 'file-npm' | 'file-shell' | 'file-c' | 'file-cpp' | 'file-dotnet' | 'file-java' | 'file-php' | 'file-ruby' | 'file-swift' | 'file-kotlin' | 'file-dart' | 'file-lua' | 'file-powershell' | 'file-database' | 'file-image' | 'file-archive' | 'file-log' | 'file-key' | 'file-config' | 'panel-right' | 'memory' | 'execution-memory' | 'web-fetch' | 'http-response' | 'response-body' | 'tool-output' | 'link' | 'branch' | 'copy' | 'window' | 'archive' | 'restore' | 'folder-minus' | 'window-minimize' | 'window-maximize' | 'window-restore' | 'select-chats' | 'chat-running' | 'refresh' | 'save' | 'home' | 'library' | 'settings' | 'panel' | 'new-chat' | 'model-preview' | 'search' | 'pin' | 'folder' | 'folder-open' | 'folder-plus' | 'chevron' | 'history' | 'more' | 'edit' | 'close' | 'sort' | 'file' | 'file-code' | 'language' | 'check' | 'trash' | 'shield' | 'send' | 'sparkles' | 'warning' | 'plus';

export interface NavigationItem {
  readonly path: string;
  readonly label: string;
  readonly icon: IconName;
}

export const SSH_ROUTE = '/ssh';
export const COLAB_ROUTE = '/colab';

export const NAVIGATION_ITEMS = [
  { path: '/', label: 'Home', icon: 'home' },
  { path: '/library', label: 'Library', icon: 'library' },
  { path: '/settings', label: 'Settings', icon: 'settings' },
  { path: COLAB_ROUTE, label: 'Google Colab', icon: 'colab' },
] as const satisfies readonly NavigationItem[];
