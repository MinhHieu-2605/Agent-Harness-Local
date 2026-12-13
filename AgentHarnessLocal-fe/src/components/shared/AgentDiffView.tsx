// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Diff nhận dữ liệu thuần, không thay đổi payload phê duyệt ===
import {useMemo} from 'react';
import {highlightAgentDiff} from '../../core/utils/agentDiffHighlight.util';
import {CodeTokenNode} from './CodeTokenNode';
import type {AgentDiff} from '../../config/agentActivity.config';
import {useTranslation} from '../../effects/useTranslation.effect';
interface Props {source:string;parsed:Pick<AgentDiff,'rows'>|null;filename?:string;}
export function AgentDiffView({source,parsed,filename=''}:Props){
 const t=useTranslation();
 const rows=useMemo(()=>parsed?.rows.filter(row=>row.kind!=='note')??[],[parsed]);
 const tokens=useMemo(()=>highlightAgentDiff(rows,filename),[rows,filename]);
 if(!parsed)return <pre className="agent-activity-source" tabIndex={0} aria-label={t('Diff')}><code>{source}</code></pre>;
 return <pre className="agent-activity-source agent-diff agent-syntax" tabIndex={0} aria-label={t('Diff')}><code>{rows.map((row,index)=><span key={index} className={`agent-diff-row agent-diff-${row.kind}`}>
  <span className="agent-diff-gutter" aria-hidden="true">{row.oldLine}</span><span className="agent-diff-gutter" aria-hidden="true">{row.newLine}</span>
  <span className="agent-diff-sign" aria-hidden="true">{row.kind==='add'?'+':row.kind==='remove'?'−':''}</span>
  <span className="agent-diff-text">{tokens[index].map((token,tokenIndex)=><CodeTokenNode key={tokenIndex} token={token}/>)}{row.noNewline&&<span className="agent-diff-no-newline" role="img" aria-label={t('No newline at end of file')} data-tooltip={t('No newline at end of file')}/>}{row.crlf&&<span className="agent-diff-ending" aria-label={t('Line ending')}>{row.noNewline?'CR':'CRLF'}</span>}</span>
 </span>)}</code></pre>;
}
