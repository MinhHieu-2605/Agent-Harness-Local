// Fixture kiểm tra layout và đính kèm thật; không được nhập vào app production.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ChatMessage, ChatSession } from '../../src/config/chat.config';
import { useChatSessions } from '../../src/core/hooks/useChatSessions.hook';
import { FolderPanelToggle } from '../../src/components/shared/FolderPanelToggle';
import { ChatWindow } from '../../src/components/shared/ChatWindow';
import '../../src/styles/global.css';
import './chat-layout.css';

const MESSAGES: ChatMessage[] = Array.from({ length: 40 }, (_,index) => ({ id: `fixture-${index}`, role: index % 2 ? 'user' : 'assistant', content: `Layout test message ${index + 1}\nLong content to check scrolling under the floating composer.\nLast line of this message.` }));
function Fixture() {
  const chat = useChatSessions();
  const [folderOpen, setFolderOpen] = useState(false);
  const [width, setWidth] = useState('medium');
  const active = chat.sessions.find(session => session.id === chat.activeSessionId);
  const session: ChatSession = active ? { ...active, messages: MESSAGES } : { id: 'fixture', title: 'Chat layout fixture', folderId: null, pinned: false, draft: '', approvalMode: 'ask', modelId: null, messages: MESSAGES, attachments: [] };
  return <>
    <header className="fixture-controls"><label>Test width <select aria-label="Test width" value={width} onChange={event => setWidth(event.target.value)}><option value="narrow">360px</option><option value="medium">420px</option><option value="wide">720px</option></select></label></header>
    <main className={`fixture-shell fixture-shell--${width}`}><ChatWindow headingActions={<FolderPanelToggle isOpen={folderOpen} onToggle={() => setFolderOpen(value => !value)} />} session={session} models={[]} onDraftChange={chat.setDraft} onApprovalChange={chat.setApprovalMode} onModelChange={chat.setModel} onSend={chat.sendMessage} onAddAttachments={chat.addAttachments} onRemoveAttachment={chat.removeAttachment} /></main>
  </>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
