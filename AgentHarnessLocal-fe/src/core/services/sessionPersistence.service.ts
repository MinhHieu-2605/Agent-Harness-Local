// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu dữ liệu và giới hạn lưu trữ ===
import { MAX_ATTACHMENT_BYTES, SESSION_SAVE_DELAY_MS } from '../../config/storage.config';
import type { ChatAttachment, ChatSession } from '../../config/chat.config';
import type { DesktopBridge } from '../../config/folder.config';
import type { StorageBootstrap, StoredAttachment, StoredFile, StoredSession } from '../../config/storage.config';

// === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Cache File bất biến và hàng đợi ghi theo vòng đời renderer ===
const fileCache = new WeakMap<File, Promise<StoredFile>>();
// Mã hóa byte thật và tái sử dụng kết quả cho cùng File bất biến.
async function encodeFile(file: File): Promise<StoredFile> {
  let cached = fileCache.get(file);
  if (!cached) {
    cached = (async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
      return { name: file.name, type: file.type, lastModified: file.lastModified, relativePath: file.webkitRelativePath || undefined, data: btoa(binary) };
    })();
    fileCache.set(file, cached);
  }
  return cached;
}
// Lưu đầy đủ byte tệp trong phiên sau khi kiểm tra giới hạn tổng payload.
export async function serializeSession(session: ChatSession): Promise<StoredSession> {
  const attachments = [...session.attachments, ...session.messages.flatMap(message => message.attachments ?? [])];
  const files = attachments.flatMap(item => item.files);
  if (files.reduce((size, file) => size + file.size, 0) > MAX_ATTACHMENT_BYTES) throw new Error('Session attachments exceed the 24 MB storage limit. Remove attachments before saving.');
  const encode = async (items: ChatAttachment[]): Promise<StoredAttachment[]> => Promise.all(items.map(async item => ({ ...item, files: await Promise.all(item.files.map(encodeFile)) })));
  return { ...session, attachments: await encode(session.attachments), messages: await Promise.all(session.messages.map(async message => ({ ...message, ...(message.attachments ? { attachments: await encode(message.attachments) } : {}) }))) } as StoredSession;
}
const LEGACY_CODE_MODE_PREFIX = '/code ';

function legacyCodeModePrompt(content: string): string | undefined {
  const text = content.trimStart();
  return text.startsWith(LEGACY_CODE_MODE_PREFIX) ? text.slice(LEGACY_CODE_MODE_PREFIX.length) : undefined;
}

// Khôi phục File thật; dữ liệu không đầy đủ gây lỗi thay vì tạo tệp rỗng.
export function deserializeSession(session: StoredSession): ChatSession {
  if (!session || typeof session.id !== 'string' || !Array.isArray(session.messages) || !Array.isArray(session.attachments) || typeof session.draft !== 'string') throw new Error('Saved session is invalid.');
  let total = 0;
  const decode = (items: StoredAttachment[]): ChatAttachment[] => items.map(item => ({ ...item, files: item.files.map(value => {
    if (typeof value.data !== 'string' || value.data.length > MAX_ATTACHMENT_BYTES * 4 / 3 + 4) throw new Error('Saved attachment is invalid.');
    const binary = atob(value.data);
    total += binary.length;
    if (total > MAX_ATTACHMENT_BYTES) throw new Error('Saved attachments exceed the storage limit.');
    const file = new File([Uint8Array.from(binary, character => character.charCodeAt(0))], value.name, { type: value.type, lastModified: value.lastModified });
    if (value.relativePath) Object.defineProperty(file, 'webkitRelativePath', { value: value.relativePath });
    return file;
  }) }));
  const migratedDraft = session.codeMode === undefined
    ? (session.draft.trim() === '/code' ? '' : legacyCodeModePrompt(session.draft))
    : undefined;
  return {
    ...session,
    draft: migratedDraft ?? session.draft,
    codeMode: session.codeMode ?? (migratedDraft !== undefined),
    attachments: decode(session.attachments),
    messages: session.messages.map(message => {
      const migratedPrompt = message.role === 'user' && message.codeMode === undefined
        ? legacyCodeModePrompt(message.content)
        : undefined;
      const { attachments, ...storedMessage } = message;
      return {
        ...storedMessage,
        ...(migratedPrompt !== undefined ? { content: migratedPrompt, codeMode: true } : {}),
        ...(attachments ? { attachments: decode(attachments) } : {}),
      };
    }),
  };
}

type PersistenceBridge = Pick<Required<DesktopBridge>, 'saveSession' | 'deleteSession'>;
const queues = new Set<SessionPersistence>();
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Gộp ghi, tuần tự hóa xóa và giữ thay đổi lỗi để thử lại ===
export class SessionPersistence {
  private pending = new Map<string, ChatSession>();
  private baselines = new Map<string, number>();
  private conflicts = new Set<string>();
  private deleted = new Set<string>();
  private pendingDeletes = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private chain: Promise<void> = Promise.resolve();
  constructor(private bridge: PersistenceBridge, private delay = SESSION_SAVE_DELAY_MS, private onError: (error: unknown) => void = () => {}) { queues.add(this); }
  schedule(session: ChatSession) {
    if (this.deleted.has(session.id)) return;
    if (!this.baselines.has(session.id)) this.baselines.set(session.id, session.revision ?? 0);
    this.pending.set(session.id, session);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush().catch(this.onError); }, this.delay);
  }
  isDirty(id: string) { return this.pending.has(id); }
  get conflictIds() { return [...this.conflicts]; }
  get hasPending() { return !!(this.pending.size || this.pendingDeletes.size); }
  pendingSession(id: string) { return this.pending.get(id); }
  seed(session: ChatSession) {
    this.baselines.set(session.id, session.revision ?? 0);
    this.deleted.delete(session.id);
    this.conflicts.delete(session.id);
  }
  discard(id: string) {
    this.deleted.add(id);
    this.pending.delete(id);
    this.pendingDeletes.delete(id);
    this.conflicts.delete(id);
  }
  flush(): Promise<void> {
    clearTimeout(this.timer);
    const batch = [...this.pending.values()];
    const operation = this.chain.catch(() => {}).then(async () => {
      let failure: unknown;
      for (const id of [...this.pendingDeletes]) {
        try { await this.bridge.deleteSession(id); this.pendingDeletes.delete(id); }
        catch (error) { failure ??= error; }
      }
      for (const session of batch) {
        if (this.deleted.has(session.id) || this.pending.get(session.id) !== session) continue;
        try {
          const encoded = await serializeSession(session);
          const expectedRevision = this.baselines.get(session.id) ?? session.revision ?? 0;
          if (!this.deleted.has(session.id)) {
            const saved = await this.bridge.saveSession({...encoded, expectedRevision, revision:expectedRevision + 1});
            this.baselines.set(session.id, saved?.revision ?? expectedRevision + 1);
            this.conflicts.delete(session.id);
          }
          if (this.pending.get(session.id) === session) this.pending.delete(session.id);
        } catch (error) {
          if (this.deleted.has(session.id)) continue;
          const message = error instanceof Error ? error.message : String(error);
          if (/conflict|revision|tombstone|deleted/i.test(message)) {
            this.conflicts.add(session.id);
            failure ??= new Error('This chat changed in another window. Save as new chat to preserve your edits.');
          } else failure ??= error;
        }
      }
      if (failure) { this.onError(failure); throw failure; }
    });
    this.chain = operation;
    return operation;
  }
  delete(id: string) {
    return this.deleteMany([id]);
  }
  deleteMany(ids: Iterable<string>) {
    for (const id of ids) {
      this.deleted.add(id);
      this.pending.delete(id);
      this.pendingDeletes.add(id);
    }
    return this.flush();
  }
  dispose() { clearTimeout(this.timer); queues.delete(this); }
}
// Chờ mọi hàng đợi trước khi native đóng cửa sổ.
export async function flushPendingStorage() {
  do {
    const writes = await Promise.allSettled([flushStorageMutations(), ...[...queues].map(queue => queue.flush())]);
    const failed = writes.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
  } while (pendingMutations.size || [...queues].some(queue => queue.hasPending));
}
const pendingMutations = new Map<string, () => Promise<void>>();
let mutationChain: Promise<void> = Promise.resolve();
// Giữ ghi dự án và trạng thái trong cùng rào chắn đóng; lỗi còn lại sẽ được thử lại.
export function persistStorageMutation(key: string, operation: () => Promise<void>): Promise<void> {
  pendingMutations.set(key, operation);
  return flushStorageMutations();
}
export function hasPendingStorageMutation(key: string) { return pendingMutations.has(key); }
function flushStorageMutations(): Promise<void> {
  const batch = [...pendingMutations];
  const result = mutationChain.catch(() => {}).then(async () => {
    let failure: unknown;
    for (const [key, operation] of batch) {
      if (pendingMutations.get(key) !== operation) continue;
      try {
        await operation();
        if (pendingMutations.get(key) === operation) pendingMutations.delete(key);
      } catch (error) { failure ??= error; }
    }
    if (failure) throw failure;
  });
  mutationChain = result;
  return result;
}
const bootstraps = new WeakMap<DesktopBridge, Promise<StorageBootstrap>>();
// Dùng chung một bootstrap metadata cho hook chat và hook thư mục.
export function storageBootstrap(bridge: DesktopBridge): Promise<StorageBootstrap> {
  let result = bootstraps.get(bridge);
  if (!result) {
    result = bridge.storageBootstrap!().catch(error => { bootstraps.delete(bridge); throw error; });
    bootstraps.set(bridge, result);
  }
  return result;
}
