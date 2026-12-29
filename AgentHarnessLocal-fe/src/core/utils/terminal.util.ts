import type { SshConnection, SshRow } from '../../config/terminal.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Giữ nguyên bytes UTF-8/ANSI và giới hạn chiều cao panel ===
export function encodeTerminalBytes(bytes:Uint8Array){let text='';for(const byte of bytes)text+=String.fromCharCode(byte);return btoa(text);}
export function decodeTerminalBytes(value:string){return Uint8Array.from(atob(value),character=>character.charCodeAt(0));}
export function fitTerminalHeight(preferred:number,total:number,minimum:number,content:number){return Math.max(0,Math.min(Math.max(minimum,preferred),Math.max(Math.min(minimum,total),total-content)));}

export function sshServerKey(connection: SshConnection) {
  return JSON.stringify([connection.host, connection.username, connection.port]);
}

export function sshConnectionStatus(row: SshRow | undefined) {
  const live = row?.tabs.filter(tab => tab.exitCode === null) ?? [];
  if (live.some(tab => tab.ssh?.authenticated)) return 'Connected';
  if (live.length) return 'Connecting';
  return row?.session?.exitCode === 255 && !row.session.ssh?.disconnected ? 'Connection failed' : 'Disconnected';
}
