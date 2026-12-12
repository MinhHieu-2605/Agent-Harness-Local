// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Giới hạn parse và tên ngôn ngữ dùng trong khung code ===
export const CHAT_MARKDOWN_MAX_CHARACTERS=200000;
export const THINKING_CLOCK_INTERVAL_MS=250;
export const CHAT_CODE_NAMES:Readonly<Record<string,string>>={python:'Python',py:'Python',javascript:'JavaScript',js:'JavaScript',typescript:'TypeScript',ts:'TypeScript',tsx:'TSX',jsx:'JSX',html:'HTML',css:'CSS',json:'JSON',rust:'Rust',rs:'Rust',bash:'Bash',sh:'Shell',shell:'Shell',powershell:'PowerShell',sql:'SQL',go:'Go',java:'Java',cpp:'C++',c:'C',yaml:'YAML',yml:'YAML',markdown:'Markdown',md:'Markdown',text:'Plain text',plaintext:'Plain text'};

export const CHAT_RUN_LANGUAGES=['python','py','bash','sh','shell','powershell','ps1','pwsh','javascript','js','node'] as const;
