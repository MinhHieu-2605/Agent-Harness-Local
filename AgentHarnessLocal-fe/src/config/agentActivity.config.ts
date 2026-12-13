// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Nhãn và ID icon dùng chung cho thẻ công cụ ===
export const AGENT_TOOL_PRESENTATION = {
 list_files:{label:'List files',icon:'folder'},read_file:{label:'Read file',icon:'file'},search_files:{label:'Search files',icon:'search'},
 create_directory:{label:'Create folder',icon:'folder-plus'},write_file:{label:'Write file',icon:'edit'},delete_file:{label:'Delete file',icon:'trash'},run_command:{label:'Run command',icon:'terminal'},
} as const;
export const AGENT_STATUS_PRESENTATION = {
 pending:{label:'Awaiting approval',icon:'shield'},running:{label:'Running',icon:'history'},succeeded:{label:'Succeeded',icon:'check'},
 denied:{label:'Rejected',icon:'close'},blocked:{label:'Blocked',icon:'shield'},cancelled:{label:'Cancelled',icon:'stop'},error:{label:'Failed',icon:'warning'},
} as const;
export interface AgentDiffRow {kind:'add'|'remove'|'context'|'note';text:string;oldLine?:number;newLine?:number;crlf:boolean;noNewline?:boolean;}
export interface AgentDiff {rows:AgentDiffRow[];added:number;removed:number;}
