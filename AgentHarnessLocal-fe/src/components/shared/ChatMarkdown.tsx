import type {CodeRunHandle} from '../../config/codeRun.config';
// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Markdown thành React, không nạp HTML hoặc ảnh từ nội dung mô hình ===
import {createContext,useContext,useDeferredValue} from 'react';
import Markdown from 'react-markdown';
import type {Components} from 'react-markdown';
import type {Element} from 'hast';
import remarkGfm from 'remark-gfm';
import {CHAT_MARKDOWN_MAX_CHARACTERS} from '../../config/chatMarkdown.config';
import {markdownCode} from '../../core/utils/markdownCode.util';
import {ChatCodeBlock} from './ChatCodeBlock';
import {ChatSourceLink} from './ChatSourceLink';
interface CodeActions {runDisabledReason?:string;onCopy?:(text:string)=>Promise<void>;onRun?:(code:string,language:string)=>Promise<CodeRunHandle>;}
const CodeActionsContext=createContext<CodeActions>({});
function MarkdownPre({node}:{node?:Element}){const actions=useContext(CodeActionsContext);return <ChatCodeBlock {...markdownCode(node)} {...actions}/>;}
const COMPONENTS:Components={
 pre:MarkdownPre,
 code:({children})=><code className="chat-inline-code">{children}</code>,
 a:({href,children})=><ChatSourceLink href={href} numericCitationIcon>{children}</ChatSourceLink>,
 img:({alt})=><span>{alt}</span>,
 table:({children})=><div className="chat-markdown-table"><table>{children}</table></div>,
};
const PLUGINS=[remarkGfm];
export function ChatMarkdown({content,onCopyCode,onRunCode,runDisabledReason}:{runDisabledReason?:string;content:string;onRunCode?:(code:string,language:string)=>Promise<CodeRunHandle>;onCopyCode?:(text:string)=>Promise<void>}){
 // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Parse nền theo React; phản hồi dài quá giới hạn vẫn giữ nguyên text để đọc/copy ===
 const text=useDeferredValue(content);
 if(text.length>CHAT_MARKDOWN_MAX_CHARACTERS)return <div className="chat-message-content">{text}</div>;
 return <CodeActionsContext.Provider value={{onCopy:onCopyCode,onRun:onRunCode,runDisabledReason}}><div className="chat-message-content chat-markdown"><Markdown remarkPlugins={PLUGINS} components={COMPONENTS} skipHtml urlTransform={url=>/^(https?:\/\/|mailto:)/i.test(url)?url:''}>{text}</Markdown></div></CodeActionsContext.Provider>;
}
