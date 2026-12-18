// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Hợp đồng viewport và trình duyệt native ===
export interface BrowserSize { width: number; height: number; }
export interface BrowserPoint { x: number; y: number; }
export interface BrowserBounds extends BrowserSize { x: number; y: number; zoom?: number; }
export interface BrowserBookmark { url: string; title: string; }
export const BROWSER_FAVICON_PREFIX = 'data:image/png;base64,';
export interface BrowserTab { favicon?: string|null; id: string; url: string; title: string; }
export interface BrowserSnapshot { viewportScale: number; bookmarks: BrowserBookmark[]; tabs: BrowserTab[]; activeTabId: string; url: string; title: string; loading: boolean; canGoBack: boolean; canGoForward: boolean; progress: number; detached: boolean; hasPage: boolean; canDock: boolean; maximized: boolean; visible: boolean; viewportWidth: number; viewportHeight: number; error: string | null; }
export interface BrowserOwnerChange { detached: boolean; showBrowser: boolean; }
export interface BrowserRequest { action: 'bookmark-add'|'bookmark-remove'|'new-tab'|'switch-tab'|'close-tab'|'open'|'bounds'|'hide'|'close'|'close-window'|'state'|'back'|'forward'|'reload'|'stop'|'detach'|'dock'|'focus'|'minimize'|'maximize'; title?: string; tabId?: string; position?: BrowserPoint; url?: string; bounds?: BrowserBounds; }
// Kích thước tham chiếu; Desktop dùng viewport thực tế của workspace.
export const BROWSER_DESKTOP = {id:'desktop',label:'Desktop',width:1440,height:900} as const;
export const BROWSER_SEARCH_URL = 'https://www.google.com/search?q=';
export const BROWSER_PRESETS = [BROWSER_DESKTOP,{id:'tablet',label:'Tablet',width:768,height:1024},{id:'mobile',label:'Mobile',width:390,height:844}] as const;
export const BROWSER_MIN_SCALE = 0.1;
export const BROWSER_DEFAULT_SIZE: BrowserSize = {width:BROWSER_DESKTOP.width,height:BROWSER_DESKTOP.height};
export const BROWSER_MIN_SIZE: BrowserSize = {width:320,height:240};
export const BROWSER_MAX_SIZE = 4096;
export const BROWSER_POLL_MS = 500;
export const EMPTY_BROWSER: BrowserSnapshot = {viewportScale:1,bookmarks:[],tabs:[{id:'browser-preview',url:'',title:''}],activeTabId:'browser-preview',url:'',title:'',loading:false,canGoBack:false,canGoForward:false,progress:0,detached:false,hasPage:false,canDock:true,maximized:false,visible:false,viewportWidth:0,viewportHeight:0,error:null};
export interface BrowserController { state: BrowserSnapshot; toggleBookmark: (url?:string)=>void; newTab: ()=>void; selectTab: (tabId:string)=>void; closeTab: (tabId:string)=>void; address: string; opened: boolean; available: boolean; viewportReady: boolean; detach: (position?:BrowserPoint)=>void; dock: ()=>void; focus: ()=>void; windowAction: (action:'minimize'|'maximize')=>void; navigate: (url?:string)=>void; editAddress: (value:string)=>void; close: ()=>void; closeWindow: ()=>void; action: (action:'back'|'forward'|'reload'|'stop')=>void; updateViewport: (bounds:BrowserBounds|null)=>void; }
