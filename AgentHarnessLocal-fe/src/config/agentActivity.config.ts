// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Tên công cụ tiếng Anh và ID icon dùng chung cho thẻ công cụ ===
export const AGENT_TOOL_PRESENTATION = {
 list_files:{label:'List files',icon:'folder'},read_file:{label:'Read file',icon:'file'},search_files:{label:'Search files',icon:'search'},
 create_directory:{label:'Create folder',icon:'folder-plus'},write_file:{label:'Write file',icon:'edit'},copy_file:{label:'Copy file',icon:'copy'},delete_file:{label:'Delete file',icon:'trash'},run_command:{label:'Run command',icon:'terminal'},
 run_ssh_command:{label:'Run SSH command',icon:'terminal'},
 web_api:{label:'Read API or feed',icon:'file-json'},web_browser:{label:'Render web page',icon:'web-layout'},
 web_inspect:{label:'Inspect web page',icon:'file-markdown'},web_search:{label:'Search the web',icon:'search'},web_fetch:{label:'Read web source',icon:'web-fetch'},
 record_intent:{label:'Task goal',icon:'info'},code_mode_fallback:{label:'Continue with standard tools',icon:'branch'},code_mode:{label:'Code Mode',icon:'terminal'},replace_text:{label:'Replace text',icon:'edit'},edit_file:{label:'Edit file',icon:'edit'},
} as const;
export const AGENT_STATUS_PRESENTATION = {
 pending:{label:'Awaiting approval',icon:'shield'},running:{label:'Running',icon:'history'},succeeded:{label:'Succeeded',icon:'check'},
 denied:{label:'Rejected',icon:'close'},blocked:{label:'Blocked',icon:'shield'},cancelled:{label:'Cancelled',icon:'stop'},error:{label:'Failed',icon:'warning'},
} as const;
export interface AgentDiffRow {kind:'add'|'remove'|'context'|'note';text:string;oldLine?:number;newLine?:number;crlf:boolean;noNewline?:boolean;}
export interface AgentDiff {rows:AgentDiffRow[];hunkStarts:number[];added:number;removed:number;}

export interface ChatChangeSelection { messageId: string; path?: string; }
export interface ChatChangeRow { before?: AgentDiffRow; after?: AgentDiffRow; }
export const CHAT_CHANGES_PREVIEW_FILES = 3;
export const CHAT_CHANGES_CONTEXT_LINES = 2;
export const CHAT_CHANGES_MAX_MATCH_CELLS = 500_000;
