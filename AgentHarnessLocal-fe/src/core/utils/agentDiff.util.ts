// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ đổi cách trình bày; diff không hợp lệ luôn hiện nguyên văn ===
import type {AgentDiff,AgentDiffRow} from '../../config/agentActivity.config';
export function parseAgentDiff(diff:string):AgentDiff|null {
 const lines=diff.split('\n');if(lines.at(-1)==='')lines.pop();
 if(!lines[0]?.startsWith('--- ')||!lines[1]?.startsWith('+++ '))return null;
 const rows:AgentDiffRow[]=[],hunkStarts:number[]=[];let oldLine=0,newLine=0,oldLeft=0,newLeft=0,hunk=false,added=0,removed=0;
 for(const line of lines.slice(2)){
  const header=/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@$/.exec(line);
  if(header){if(hunk&&(oldLeft!==0||newLeft!==0))return null;oldLine=Number(header[1]);newLine=Number(header[3]);oldLeft=Number(header[2]??1);newLeft=Number(header[4]??1);hunk=true;hunkStarts.push(rows.length);continue;}
  if(!hunk)return null;
  if(line==='\\ No newline at end of file'){const previous=rows.at(-1);if(!previous||previous.kind==='note')return null;previous.noNewline=true;rows.push({kind:'note',text:'No newline at end of file',crlf:false});continue;}
  const prefix=line[0];if(!['+','-',' '].includes(prefix))return null;
  const text=line.slice(1),crlf=text.endsWith('\r');const row:AgentDiffRow={kind:prefix==='+'?'add':prefix==='-'?'remove':'context',text:crlf?text.slice(0,-1):text,crlf};
  if(prefix!=='+'){row.oldLine=oldLine++;oldLeft--;}
  if(prefix!=='-'){row.newLine=newLine++;newLeft--;}
  if(oldLeft<0||newLeft<0)return null;
  if(prefix==='+')added++;if(prefix==='-')removed++;rows.push(row);
 }
 return hunk&&oldLeft===0&&newLeft===0?{rows,hunkStarts,added,removed}:null;
}
