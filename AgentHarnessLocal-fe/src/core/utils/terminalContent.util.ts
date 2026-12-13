// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dòng cần hiển thị tính từ buffer xterm, có tính dòng bị wrap ===
import {TERMINAL_MAX_ROWS} from '../../config/terminal.config';
import type {TerminalContentBuffer} from '../../config/terminal.config';
export function terminalContentRows(buffer:TerminalContentBuffer):number {
 let rows=Math.max(1,buffer.baseY+buffer.cursorY+1);
 for(let index=buffer.length-1;index>=rows;index--){if(buffer.getLine(index)?.translateToString(true)){rows=index+1;break;}}
 return Math.min(TERMINAL_MAX_ROWS,rows);
}
