// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối phiên đã lưu và request chat qua native bridge ===
import { useEffect, useRef, useState } from 'react';
import {runStoredChatCode} from '../services/runCode.service';
import {writeClipboard} from '../../api/clipboard.api';
import { NEW_CHAT_TITLE } from '../../config/chat.config';
import { useColabModels } from '../services/colabModels.service';
import type { ApprovalMode, ChatAttachment, ChatAttachmentKind, ChatFolder, ChatPageContext, ChatSession } from '../../config/chat.config';
import { SESSION_SAVE_DELAY_MS } from '../../config/storage.config';
import { flushPendingStorage, SessionPersistence, storageBootstrap, deserializeSession, persistStorageMutation, hasPendingStorageMutation } from '../services/sessionPersistence.service';
import {useChatRequests} from './useChatRequests.hook';
import {createChatModelActions} from '../services/chatModels.service';
import {useAppearance} from './useAppearance.hook';
import {getAppearance} from '../stores/appearance.store';
import {useModelCatalog} from './useModelCatalog.hook';
import {chatModels} from '../utils/models.util';
import {cloneChatSession} from '../utils/cloneChatSession.util';
import { getAutoChatTitle } from '../utils/getAutoChatTitle.util';
export function useChatSessions(initialSessionId?: string) {
  const {preferences: {defaultApprovalMode}} = useAppearance();
  const {catalog}=useModelCatalog();const models=chatModels(catalog);
  const colabModels = useColabModels();
  if (typeof window !== 'undefined' && window.desktop?.checkColabModel) models.push(...colabModels);
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ phiên khi đóng/mở panel trong cùng layout ===
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [folders, setFolders] = useState<ChatFolder[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [storageLoading, setStorageLoading] = useState(typeof window !== 'undefined' && !!window.desktop?.storageBootstrap);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [conflictSessionIds, setConflictSessionIds] = useState<string[]>([]);
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const hydrated = useRef(new Set<string>());
  const deleted = useRef(new Set<string>());
  const knownRemoteSessions = useRef(new Set<string>());
  const changed = useRef(new Set<string>());
  const pendingLoads = useRef(new Map<string, Promise<void>>());
  const persisted = useRef(new Map<string, ChatSession>());
  const persistence = useRef<SessionPersistence | null>(null);
  const mounted = useRef(true);
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const reportError = (error: unknown) => {
    if (mounted.current) {
      setStorageError(error instanceof Error ? error.message : String(error));
      setConflictSessionIds(persistence.current?.conflictIds ?? []);
    }
  };
  const newId = () => crypto.randomUUID();
  const requests=useChatRequests({get:id=>deleted.current.has(id)?undefined:sessionsRef.current.find(s=>s.id===id),model:id=>models.find(m=>m.id===id)??models.find(m=>m.id===catalog.defaultModelId),flush:flushChat,commit:commitChat});
  const activeSessionRef = useRef<string | null>(null);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Khôi phục metadata, tải thân phiên khi chọn và ghi thay đổi ===
  useEffect(() => {
    mounted.current = true;
    const bridge = window.desktop;
    if (!bridge?.storageBootstrap || !bridge.saveSession || !bridge.deleteSession) return;
    const queue = new SessionPersistence({saveSession: bridge.saveSession, deleteSession: bridge.deleteSession}, SESSION_SAVE_DELAY_MS, reportError);
    persistence.current = queue;
    let cancelled = false;
    void storageBootstrap(bridge).then(bootstrap => {
      if (cancelled) return;
      for (const item of bootstrap.sessions) knownRemoteSessions.current.add(item.id);
      setFolders(items => [...bootstrap.folders.filter(folder => !items.some(item => item.id === folder.id)), ...items]);
      setSessions(items => [...bootstrap.sessions.filter(session => !deleted.current.has(session.id) && !items.some(item => item.id === session.id)).map(session => ({...session, draft:'', messages:[], attachments:[]})), ...items]);
      const selected = activeSessionRef.current ?? initialSessionId ?? bootstrap.activeSessionId;
      activeSessionRef.current = selected;
      setActiveSessionId(selected);
      setStorageLoading(false);
      if (selected) void ensureHydrated(selected).catch(() => {});
    }).catch(error => { reportError(error); setStorageLoading(false); });
    const stop = bridge.onStorageChanged?.((id) => {
      void bridge.storageBootstrap!().then(bootstrap => {
        if (cancelled) return;
        setFolders(current => [
          ...bootstrap.folders.map(folder => hasPendingStorageMutation(`project-rename:${folder.id}`) ? current.find(item => item.id === folder.id) ?? folder : folder),
          ...current.filter(folder => !bootstrap.folders.some(item => item.id === folder.id) && hasPendingStorageMutation(`project-create:${folder.id}`)),
        ]);
        const remoteIds = new Set(bootstrap.sessions.map(item => item.id));
        for (const local of sessionsRef.current) {
          if (remoteIds.has(local.id) || deleted.current.has(local.id) || (!knownRemoteSessions.current.has(local.id) && id !== local.id)) continue;
          // Native deletion is authoritative; move unsaved local content to a fresh identity.
          const dirty = changed.current.has(local.id) || queue.isDirty(local.id);
          const recover = dirty && hydrated.current.has(local.id) ? {...local, id:newId(), revision:0, title:`Recovered ${local.title}`, titleMode:'custom' as const} : null;
          deleted.current.add(local.id);
          hydrated.current.delete(local.id);
          changed.current.delete(local.id);
          queue.discard(local.id);
          if (recover) {
            hydrated.current.add(recover.id);
            changed.current.add(recover.id);
            setSessions(current => [recover, ...current.filter(item => item.id !== local.id)]);
            setStorageError('This chat was deleted in another window. Your unsaved edits were recovered as a new chat.');
            if (activeSessionRef.current === local.id) {activeSessionRef.current=recover.id;setActiveSessionId(recover.id);}
          } else setSessions(current => current.filter(item => item.id !== local.id));
          setConflictSessionIds(queue.conflictIds);
        }
        for (const item of bootstrap.sessions) knownRemoteSessions.current.add(item.id);
        for (const item of bootstrap.sessions) {
          if ((!id || id === item.id) && !changed.current.has(item.id) && !queue.isDirty(item.id)) hydrated.current.delete(item.id);
        }
        setSessions(current => {
          const metadata = new Map(bootstrap.sessions.map(item => [item.id, item]));
          return [...current.filter(item => metadata.has(item.id) || !knownRemoteSessions.current.has(item.id) || (changed.current.has(item.id) || queue.isDirty(item.id))).map(item => {
            const next = metadata.get(item.id);
            metadata.delete(item.id);
            if (next && !(changed.current.has(item.id) || queue.isDirty(item.id))) {
              return (!id || id === item.id) ? {...item, ...next} : item;
            }
            return item;
          }), ...[...metadata.values()].map(item => ({...item, draft:'',messages:[],attachments:[]}))];
        });
        const selected = activeSessionRef.current;
        if (selected && !bootstrap.sessions.some(item => item.id === selected) && !changed.current.has(selected) && !queue.isDirty(selected)) {
          activeSessionRef.current = null;
          setActiveSessionId(null);
        }
        if (selected && (!id || id === selected) && !changed.current.has(selected) && !queue.isDirty(selected) && bootstrap.sessions.some(item => item.id === selected)) {
          hydrated.current.delete(selected);
          void ensureHydrated(selected).catch(() => {});
        }
      }).catch(reportError);
    });
    const flush = () => { void queue.flush().catch(reportError); };
    window.addEventListener('pagehide', flush);
    return () => { cancelled = true; mounted.current = false; stop?.(); window.removeEventListener('pagehide', flush); void queue.flush().catch(() => {}).finally(() => queue.dispose()); persistence.current = null; };
  }, [initialSessionId]);
  useEffect(() => {
    if (storageLoading) return;
    for (const session of sessions) {
      if (hydrated.current.has(session.id) && persisted.current.get(session.id) !== session) {
        persisted.current.set(session.id, session);
        persistence.current?.schedule(session);
        changed.current.delete(session.id);
      }
    }
  }, [sessions, storageLoading]);
  useEffect(() => {
    if (!storageLoading && window.desktop?.saveState && !initialSessionId) void persistStorageMutation('state-active-session', () => window.desktop!.saveState!({activeSessionId})).catch(reportError);
  }, [activeSessionId, storageLoading, initialSessionId]);
  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Nạp phiên và áp dụng thao tác sau khi đủ dữ liệu ===
  // Ghi snapshot trước khi gửi để không mất bản nháp nếu app đóng hoặc API lỗi.
  async function flushChat(value:ChatSession){if(!persistence.current)throw {code:'native_only'};persistence.current.schedule(value);try{await persistence.current.flush();}catch{throw {code:'storage'};}}
  // Snapshot native trả lời vẫn đi qua hàng đợi CAS đang có, không ghi đè dữ liệu cửa sổ khác.
  async function commitChat(value:ChatSession){if(!mounted.current||deleted.current.has(value.id))throw {code:'session'};persisted.current.set(value.id,value);sessionsRef.current=sessionsRef.current.map(s=>s.id===value.id?value:s);setSessions(items=>items.map(s=>s.id===value.id?value:s));await flushChat(value);}
  function sendMessage(id:string|null=activeSessionRef.current,sshSessionId?:string|null){const session=sessionsRef.current.find(s=>s.id===id);if(!id||!session||!models.some(m=>m.id===session.modelId||m.id===catalog.defaultModelId))return false;return requests.send(id,sshSessionId);}
  // Tải thân phiên đúng một lần khi cần, giữ stub khỏi luồng ghi cho tới khi đọc thành công.
  function ensureHydrated(id: string): Promise<void> {
    if (hydrated.current.has(id) || !window.desktop?.loadSession) return Promise.resolve();
    const pending = pendingLoads.current.get(id);
    if (pending) return pending;
    setLoadingSessionId(id);
    const load = window.desktop.loadSession(id).then(value => {
      const session = deserializeSession(value);
      if (session.id !== id) throw new Error('Saved session identity does not match.');
      if (!mounted.current || deleted.current.has(id)) return;
      hydrated.current.add(id);
      persistence.current?.seed(session);
      persisted.current.set(id, session);
      setSessions(items => items.map(item => item.id === id ? session : item));
    }).catch(error => { reportError(error); throw error; }).finally(() => {
      pendingLoads.current.delete(id);
      if (mounted.current) setLoadingSessionId(current => current === id ? null : current);
    });
    pendingLoads.current.set(id, load);
    return load;
  }
  // Chờ thân phiên trước khi áp dụng chỉnh sửa, giữ thứ tự các thao tác trong lúc tải.
  function updateSession(id: string, update: (session: ChatSession) => ChatSession) {
    changed.current.add(id);
    if (typeof window !== 'undefined' && window.desktop?.loadSession && !hydrated.current.has(id)) {
      void ensureHydrated(id).then(() => { if (!deleted.current.has(id)) setSessions(items => items.map(item => item.id === id ? update(item) : item)); }).catch(() => {});
      return;
    }
    setSessions(items => items.map(item => item.id === id ? update(item) : item));
  }
  // Giữ toàn bộ nội dung cục bộ dưới UUID mới, sau đó cho phép đọc lại phiên gốc từ native.
  function saveAsNewSession(targetId: string | null = conflictSessionIds[0] ?? activeSessionRef.current) {
    if (!targetId) return null;
    const source = sessionsRef.current.find(item => item.id === targetId) ?? persistence.current?.pendingSession(targetId);
    if (!source || !hydrated.current.has(targetId)) return null;
    const id = newId();
    const recovered: ChatSession = {...source, id, revision:0, title:`Recovered ${source.title}`, titleMode:'custom'};
    persistence.current?.discard(targetId);
    changed.current.delete(targetId);
    hydrated.current.delete(targetId);
    hydrated.current.add(id);
    changed.current.add(id);
    setSessions(items => [recovered, ...items]);
    activeSessionRef.current = id;
    setActiveSessionId(id);
    setConflictSessionIds(persistence.current?.conflictIds ?? []);
    setStorageError(null);
    return id;
  }
  // Tạo phiên ở đầu danh sách Gần đây, không tự tạo nội dung hội thoại giả.
  function createSession(folderId: string | null = null) {
    const id = newId();
    hydrated.current.add(id);
    changed.current.add(id);
    const approvalMode = getAppearance().preferences.defaultApprovalMode;
    setSessions((items) => [{ id, title: NEW_CHAT_TITLE, titleMode: 'auto', folderId, pinned: false, archived: false, draft: '', codeMode: false, approvalMode, modelId: catalog.defaultModelId, messages: [], attachments: [] }, ...items]);
    activeSessionRef.current = id;
    setActiveSessionId(id);
    return id;
  }
  // Tạo dự án sau khi form xác nhận; trả ID để core gắn cây thư mục.
  function createFolder(title: string) {
    if (!title.trim()) return null;
    const folder = { id: newId(), title: title.trim() };
    setFolders((items) => [...items, folder]);
    return folder.id;
  }
  // Đổi tên dự án sau khi EditValueDialog xác nhận, không sửa trực tiếp trên danh sách.
  function renameFolder(id: string, title: string) {
    if (!title.trim()) return;
    setFolders((items) => items.map((item) => item.id === id ? { ...item, title: title.trim() } : item));
    if (typeof window !== 'undefined' && window.desktop?.saveProject) void persistStorageMutation(`project-rename:${id}`, () => window.desktop!.saveProject!({id, title: title.trim()})).catch(reportError);
  }
  async function deleteFolder(id: string) {
    const bridge = typeof window !== 'undefined' ? window.desktop : undefined;
    if (bridge?.saveProject || bridge?.deleteProject) {
      if (!bridge.deleteProject) throw new Error('Project deletion is unavailable.');
      await flushPendingStorage();
      await bridge.deleteProject(id);
    }
    setFolders(items => items.filter(folder => folder.id !== id));
    setSessions(items => items.map(item => item.folderId === id ? { ...item, folderId: null } : item));
  }
  // Ghim chỉ đổi cách nhóm hiển thị, không nhân bản một phiên thành nhiều dữ liệu.
  function togglePin(id: string) {
    updateSession(id, (item) => ({ ...item, pinned: !item.pinned }));
  }
  // Tên hiển thị dùng chung trong Đã ghim, Thư mục và Gần đây.
  function renameSession(id: string, title: string) {
    if (!title.trim()) return;
    updateSession(id, (item) => ({ ...item, title: title.trim(), titleMode: 'custom' }));
  }
  // Di chuyển phiên về thư mục hoặc về danh sách không phân thư mục.
  function moveSession(id: string, folderId: string | null) {
    updateSession(id, (item) => ({ ...item, folderId }));
  }
  // Xóa một nguồn dữ liệu chung để phiên biến mất khỏi Ghim, Dự án và Gần đây cùng lúc.
  function deleteSession(id: string) {
    deleteSessions([id]);
  }
  function deleteSessions(ids: string[]) {
    const targets = new Set(ids);
    if (!targets.size) return;
    for (const id of targets) {
      void requests.cancel(id);
      deleted.current.add(id);
    }
    void persistence.current?.deleteMany(targets).catch(reportError);
    setSessions(items => items.filter(item => !targets.has(item.id)));
    if (activeSessionRef.current && targets.has(activeSessionRef.current)) activeSessionRef.current = null;
    setActiveSessionId(current => current && targets.has(current) ? null : current);
  }
  // Chọn phiên hiện có, đồng bộ tham chiếu cho các thao tác liên tiếp trong cùng một sự kiện.
  function selectSession(id: string) {
    if (!sessions.some((session) => session.id === id)) return;
    activeSessionRef.current = id;
    setActiveSessionId(id);
    if (typeof window !== 'undefined' && window.desktop?.loadSession) void ensureHydrated(id).catch(() => {});
  }
  // Giữ bản nháp theo phiên; nhập ở màn trống mới khởi tạo một phiên thật trong bộ nhớ.
  function setDraft(value: string, targetId: string | null = activeSessionRef.current) {
    if (!value && !targetId) return;
    const id = targetId ?? createSession();
    updateSession(id, (session) => ({ ...session, draft: value, title: session.titleMode !== 'custom' && session.messages.length === 0 ? getAutoChatTitle(value) : session.title }));
  }
  // Lưu chế độ của phiên; lựa chọn này chưa tự cấp quyền thực thi công cụ hoặc quyền OS.
  function setApprovalMode(mode: ApprovalMode, targetId: string | null = activeSessionRef.current) {
    const id = targetId ?? createSession();
    updateSession(id, (session) => ({ ...session, approvalMode: mode }));
  }
  function setCodeMode(codeMode: boolean, targetId: string | null = activeSessionRef.current) {
    const id = targetId ?? createSession();
    updateSession(id, (session) => ({ ...session, codeMode }));
  }
  // Model/Thinking dùng chung cho chat chính và chat tách, vẫn cập nhật qua hàng đợi phiên.
  const {setModel,setThinking}=createChatModelActions({sessions,models,defaultModelId:catalog.defaultModelId,activeId:()=>activeSessionRef.current,createSession,updateSession});
  // Giữ File thật theo phiên; thư mục được nhóm theo đường dẫn mà bộ chọn cung cấp.
  function addAttachments(files: File[], kind: ChatAttachmentKind, targetId: string | null = activeSessionRef.current) {
    if (!files.length) return;
    const id = targetId ?? createSession();
    const folderName = kind === 'folder' ? files[0].webkitRelativePath?.split('/').slice(0, -1)[0] : undefined;
    const attachments: ChatAttachment[] = folderName
      ? [{ id: newId(), name: folderName, kind: 'folder', files: [...files] }]
      : files.map((file) => ({ id: newId(), name: file.name, kind: 'file', files: [file] }));
    updateSession(id, (session) => ({ ...session, attachments: [...session.attachments, ...attachments] }));
  }
  // Gỡ bản tham chiếu đính kèm, không thay đổi dữ liệu trên filesystem.
  function removeAttachment(attachmentId:string,targetId:string|null=activeSessionRef.current){if(targetId)updateSession(targetId,session=>({...session,attachments:session.attachments.filter(item=>item.id!==attachmentId)}));}
  // Phân nhánh bằng bản sao độc lập của lịch sử/bản nháp; File bất biến giữ tham chiếu thật.
  function branchSession(id: string) {
    const source = sessions.find((item) => item.id === id);
    if (!source || (typeof window !== 'undefined' && window.desktop?.loadSession && !hydrated.current.has(id))) {
      if (source) void ensureHydrated(id).catch(() => {});
      return null;
    }
    const branchId = newId();
    hydrated.current.add(branchId);
    changed.current.add(branchId);
    const branch=cloneChatSession(source,branchId,newId);
    setSessions((items) => [branch, ...items]);
    activeSessionRef.current = branchId;
    setActiveSessionId(branchId);
    return branchId;
  }
  // Lưu trữ không xóa lịch sử, bản nháp, tệp hoặc liên kết dự án.
  function archiveSession(id: string) {
    updateSession(id, (item) => ({ ...item, archived: true }));
    if (activeSessionRef.current === id) { activeSessionRef.current = null; setActiveSessionId(null); }
  }
  // Khôi phục phiên vào đúng nhóm ban đầu.
  function restoreSession(id:string){updateSession(id,item=>({...item,archived:false}));}
  // Ràng buộc callback theo ID để cửa sổ tách không sửa nhầm phiên đang chọn ở cửa sổ chính.
  function sessionContext(id: string | null, fallbackFolderId: string | null = null, sshSessionId?: string | null): ChatPageContext {
    const session = sessions.find((item) => item.id === id) ?? null;
    const folderId = session ? session.folderId : fallbackFolderId;
    const request=requests.state(id);
    const modelId=models.some(m=>m.id===session?.modelId)?session!.modelId:catalog.defaultModelId;
    const presented=session?{...session,modelId,thinking:!!(session.thinking&&models.find(m=>m.id===modelId)?.thinking)}:null;
    return { onRespondApproval:id&&request.canStop&&request.partial?(activityId,allow)=>requests.respondApproval(id,request.partial!.requestId,activityId,allow):undefined,onRunCode:sshSessionId===undefined&&id&&typeof window!=='undefined'&&window.desktop?.runtime==='tauri'?(code,language)=>runStoredChatCode(id,code,language,{get:id=>deleted.current.has(id)?undefined:sessionsRef.current.find(item=>item.id===id),flush:flushChat,commit:commitChat}):undefined,onCopyCode:writeClipboard,onCopyMessage:async messageId=>{const message=session?.messages.find(item=>item.id===messageId);if(message)await writeClipboard(message.content);},partial:request.partial,replacingId:request.replacingId,sending:request.pending,requestError:request.error,requestErrorCode:request.errorCode,onDismissRequestError:id?code=>requests.dismissError(id,code):undefined,onStop:id&&request.canStop?()=>{void requests.cancel(id);}:undefined,onRetry:id?()=>{void requests.retry(id,sshSessionId);}:undefined,onContinue:id&&(!request.pending||request.canStop)?()=>{void requests.resume(id,sshSessionId);}:undefined,session: session && (typeof window === 'undefined' || !window.desktop?.loadSession || hydrated.current.has(session.id)) ? presented : null, loading: storageLoading || !!(session && !hydrated.current.has(session.id) && typeof window !== 'undefined' && window.desktop?.loadSession), projectName: folders.find((folder) => folder.id === folderId)?.title, models, defaultApprovalMode, defaultModelId:catalog.defaultModelId,
      onDraftChange: (value) => setDraft(value, id), onCodeModeChange: (value) => setCodeMode(value, id), onApprovalChange: (mode) => setApprovalMode(mode, id),
      onThinkingChange: value=>setThinking(value,id), onModelChange: (modelId) => setModel(modelId, id), onSend: () => sendMessage(id,sshSessionId),
      onAddAttachments: (files, kind) => addAttachments(files, kind, id), onRemoveAttachment: (attachmentId) => removeAttachment(attachmentId, id) };
  }
  const runningSessionIds = new Set(sessions.filter(session => requests.state(session.id).pending).map(session => session.id));
  const [recentSessionIds, setRecentSessionIds] = useState<string[]>([]);
  const previousRunning = useRef<ReadonlySet<string>>(new Set());
  const previousActive = useRef<string | null>(null);

  useEffect(() => {
    const running = runningSessionIds;
    const promoted = [...running].filter(id => !previousRunning.current.has(id));
    const active = activeSessionId;
    if (active && active !== previousActive.current && !promoted.includes(active)) promoted.unshift(active);
    previousRunning.current = running;
    previousActive.current = active;
    if (promoted.length) {
      setRecentSessionIds(ids => [...promoted, ...ids.filter(id => !promoted.includes(id))]);
    }
  }, [activeSessionId, runningSessionIds]);

  return { recentSessionIds, runningSessionIds, storageLoading, storageError, loadingSessionId, conflictSessionIds, saveAsNewSession, branchSession, archiveSession, restoreSession, sessionContext, sessions, folders, activeSessionId, deleteSession, deleteSessions, createSession, createFolder, renameFolder, deleteFolder, togglePin, renameSession, moveSession, selectSession, setDraft, setApprovalMode, setModel, sendMessage, addAttachments, removeAttachment };
}
