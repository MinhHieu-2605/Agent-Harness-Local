// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Tô hai bản code riêng, giữ ngữ cảnh chuỗi/chú thích nhiều dòng ===
import type {AgentDiffRow} from '../../config/agentActivity.config';
import type {CodeToken} from '../../config/folder.config';
import {getCodeLanguage} from './fileViewer.util';
import {highlightCode} from './highlightCode.util';
function splitTokenLines(tokens:CodeToken[]):CodeToken[][] {
 const lines:CodeToken[][]=[[]];
 function visit(token:CodeToken,parents:string[]){
  if(token.type==='element'){for(const child of token.children)visit(child,[...parents,token.className]);return;}
  for(const [index,value] of token.value.split('\n').entries()){
   if(index)lines.push([]);if(!value)continue;
   let item:CodeToken={type:'text',value};
   for(let i=parents.length-1;i>=0;i--)item={type:'element',className:parents[i],children:[item]};
   lines[lines.length-1].push(item);
  }
 }
 for(const token of tokens)visit(token,[]);
 return lines;
}
export function highlightAgentDiff(rows:AgentDiffRow[],filename:string):CodeToken[][] {
 const language=getCodeLanguage(filename.split(/[\\/]/).at(-1)??'');
 const before=rows.filter(row=>row.kind==='remove'||row.kind==='context');
 const after=rows.filter(row=>row.kind==='add'||row.kind==='context');
 const oldLines=splitTokenLines(highlightCode(before.map(row=>row.text).join('\n'),language));
 const newLines=splitTokenLines(highlightCode(after.map(row=>row.text).join('\n'),language));
 let oldIndex=0,newIndex=0;
 return rows.map(row=>{
  const old=row.kind==='remove'||row.kind==='context'?oldLines[oldIndex++]:undefined;
  const current=row.kind==='add'||row.kind==='context'?newLines[newIndex++]:undefined;
  return (row.kind==='remove'?old:current)??[{type:'text',value:row.text}];
 });
}
