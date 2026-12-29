// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Hợp đồng PTY và cấu hình Terminal tập trung ===
export type TerminalShell='bash'|'powershell';
export interface SshConnection {name: string; host: string; username: string; port: number;}
export interface SshProfile extends SshConnection {id: string;}
export interface SshServer extends SshConnection {authenticated: boolean; disconnected: boolean; tabNumber: number; passwordPrompt?: number | null;}
export const SSH_PASSWORD_MAX_LENGTH = 1024;
export const SSH_NAME_MAX_LENGTH = 80;
export const SSH_DEFAULT_PORT = 22;
export const SSH_MAX_PORT = 65535;
export type TerminalMode='terminal'|'output';
export interface TerminalSession {id:string;title:string;projectId:string|null;cwd:string;shell:TerminalShell | 'ssh';ssh?:SshServer|null;busy:boolean;exitCode:number|null;sequence:number;}
export interface TerminalShellOption {id:TerminalShell;label:string;available:boolean;}
export interface TerminalState {sessions:TerminalSession[];shells:TerminalShellOption[];activeId:string|null;detached:boolean;maximized:boolean;canDock:boolean;sshProfiles?:SshProfile[];}
export interface TerminalChunk {start:number;end:number;tail:number;data:string;truncated:boolean;exitCode:number|null;replayEnd:number;}
export type TerminalAction='detach'|'dock'|'focus'|'minimize'|'maximize'|'select'|'refresh-shells'|'ssh-rename'|'ssh-disconnect'|'ssh-delete';
export interface TerminalBridge {respondSshPassword:(id:string,prompt:number,password:string|null)=>Promise<void>;state:(ssh?:boolean)=>Promise<TerminalState>;create:(request:{shell:TerminalShell;projectId:string|null} | {shell:'ssh';ssh:SshConnection;newTab?:boolean;startInBackground?:boolean})=>Promise<TerminalState>;read:(id:string,cursor:number,interactive?:boolean)=>Promise<TerminalChunk>;write:(id:string,data:string)=>Promise<void>;resize:(id:string,cols:number,rows:number)=>Promise<void>;close:(id:string,force:boolean)=>Promise<TerminalState>;action:(action:TerminalAction,id?:string,name?:string)=>Promise<TerminalState>;onOwnerChanged:(callback:(detached:boolean)=>void)=>()=>void;}
export interface SshRow {profile:SshProfile;session?:TerminalSession;tabs:TerminalSession[];}
export interface TerminalController {respondSshPassword:(id:string,prompt:number,password:string|null)=>Promise<void>;sshRows:SshRow[];activeSshRow?:SshRow;state:TerminalState;active:TerminalSession|null;open:boolean;maximized:boolean;mode:TerminalMode;error:string|null;creating:boolean;available:boolean;shell:TerminalShell;closeRequest:TerminalSession|null;toggle:()=>void;hide:()=>void;maximize:()=>void;setMode:(mode:TerminalMode)=>void;create:(shell?:TerminalShell)=>void;connectSsh:(connection:SshConnection,newTab?:boolean,startInBackground?:boolean)=>Promise<void>;renameSsh:(id:string,name:string)=>void;disconnectSsh:(id:string)=>void;deleteSsh:(id:string)=>void;select:(id:string)=>void;requestClose:(id:string)=>void;confirmClose:()=>void;cancelClose:()=>void;detach:()=>void;dock:()=>void;focus:()=>void;windowAction:(action:'minimize'|'maximize')=>void;refreshShells:()=>void;read:(id:string,cursor:number,interactive?:boolean)=>Promise<TerminalChunk>;write:(id:string,data:Uint8Array)=>Promise<void>;resize:(id:string,cols:number,rows:number)=>Promise<void>;readClipboard:()=>Promise<string>;writeClipboard:(text:string)=>Promise<void>;reportError:(error:unknown)=>void;}
export const TERMINAL_EMPTY:TerminalState={sessions:[],shells:[{id:'bash',label:'Bash',available:false},{id:'powershell',label:'PowerShell',available:false}],activeId:null,detached:false,maximized:false,canDock:true};
export const TERMINAL_POLL_MS=500;
export const TERMINAL_OUTPUT_POLL_MS=60;
export const TERMINAL_SCROLLBACK=2000;
export const TERMINAL_EXIT_DRAIN_READS=3;
export const TERMINAL_RESIZE_DEBOUNCE_MS=60;
export const TERMINAL_RESIZE_STEP=16;
export const TERMINAL_MAX_COLS=500;
export const TERMINAL_MAX_ROWS=300;

export const TERMINAL_EMULATOR_OPTIONS={cursorStyle:'bar',cursorInactiveStyle:'bar',cursorWidth:1,drawBoldTextInBrightColors:false,minimumContrastRatio:4.5} as const;
export const TERMINAL_THEME_TOKENS={black:'--color-terminal-black',red:'--color-terminal-red',green:'--color-terminal-green',yellow:'--color-terminal-yellow',blue:'--color-terminal-blue',magenta:'--color-terminal-magenta',cyan:'--color-terminal-cyan',white:'--color-terminal-white',brightBlack:'--color-terminal-bright-black',brightRed:'--color-terminal-bright-red',brightGreen:'--color-terminal-bright-green',brightYellow:'--color-terminal-bright-yellow',brightBlue:'--color-terminal-bright-blue',brightMagenta:'--color-terminal-bright-magenta',brightCyan:'--color-terminal-bright-cyan',brightWhite:'--color-terminal-bright-white'} as const;

// Chỉ đo nội dung buffer để trình bày; không truy cập process hoặc API.
export interface TerminalContentBuffer {baseY:number;cursorY:number;length:number;getLine:(index:number)=>{translateToString:(trimRight?:boolean)=>string}|undefined;}
