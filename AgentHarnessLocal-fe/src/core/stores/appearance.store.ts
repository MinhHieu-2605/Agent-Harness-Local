// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Lưu tùy chọn UI qua hàng đợi native đang có ===
import { APPEARANCE_STORAGE_KEY, DEFAULT_APPEARANCE } from '../../config/appearance.config';
import type { AppearancePreferences } from '../../config/appearance.config';
import {APPROVAL_OPTIONS, DEFAULT_APPROVAL_MODE} from '../../config/chat.config';
import type {ApprovalMode} from '../../config/chat.config';
import { DEFAULT_SSH_BACKGROUND, SSH_BACKGROUND_OPTIONS } from '../../config/settings.config';
import type { SshBackgroundPreference } from '../../config/settings.config';
import { normalizeAppearance } from '../utils/appearance.util';
import { persistStorageMutation, storageBootstrap } from '../services/sessionPersistence.service';

// === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Snapshot bất biến cho các cửa sổ React ===
type Preferences = AppearancePreferences & {defaultApprovalMode: ApprovalMode; allowBackgroundRunning: boolean; sshBackground: SshBackgroundPreference};
const defaultPreferences: Preferences = {...DEFAULT_APPEARANCE, defaultApprovalMode: DEFAULT_APPROVAL_MODE, allowBackgroundRunning: true, sshBackground: DEFAULT_SSH_BACKGROUND};
let snapshot = { preferences: defaultPreferences, ready: false, error: '' };
let nativeRate:AppearancePreferences['frameRate']|undefined;
let nativeRateQueue:Promise<void>=Promise.resolve();
const listeners = new Set<() => void>();
const pending = new Map<keyof Preferences, Preferences[keyof Preferences]>();
const revisions: Partial<Record<keyof Preferences, number>> = {};
export const getAppearance = () => snapshot;
export function subscribeAppearance(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function publish(next: typeof snapshot) {
  snapshot=next;
  const apply=window.desktop?.setUiFrameRate,rate=next.preferences.frameRate;
  if(next.ready&&apply&&rate!==nativeRate){nativeRate=rate;nativeRateQueue=nativeRateQueue.catch(()=>{}).then(()=>apply(rate)).catch(error=>{if(snapshot.preferences.frameRate===rate)publish({...snapshot,error:String(error)});});}
  for(const listener of listeners)listener();
}
function normalizePreferences(value: unknown): Preferences {
  const mode = value && typeof value === 'object' && 'defaultApprovalMode' in value ? value.defaultApprovalMode : undefined;
  const defaultApprovalMode = APPROVAL_OPTIONS.find(option => option.id === mode)?.id ?? DEFAULT_APPROVAL_MODE;
  const allowBackgroundRunning = !(value && typeof value === 'object' &&
    'allowBackgroundRunning' in value && value.allowBackgroundRunning === false);
  const ssh = value && typeof value === 'object' && 'sshBackground' in value ? value.sshBackground : null;
  const modeChoice = ssh && typeof ssh === 'object' && 'mode' in ssh ? ssh.mode : undefined;
  const profileIds = ssh && typeof ssh === 'object' && 'profileIds' in ssh && Array.isArray(ssh.profileIds)
    ? ssh.profileIds.filter((id): id is string => typeof id === 'string')
    : [];
  const sshBackground = { mode: SSH_BACKGROUND_OPTIONS.find(option => option.value === modeChoice)?.value ?? 'all', profileIds };
  return {...normalizeAppearance(value), defaultApprovalMode, allowBackgroundRunning, sshBackground};
}

function cache(preferences: Preferences) { try { localStorage.setItem(APPEARANCE_STORAGE_KEY,JSON.stringify(preferences)); } catch { /* Native vẫn là nguồn chính khi cache trình duyệt không khả dụng. */ } }

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chỉ ghi trường vừa thay đổi, không ghi đè folderModes ===
export function updateAppearance(patch: Partial<AppearancePreferences>) {
  updatePreferences(patch);
}

export function updateDefaultApprovalMode(defaultApprovalMode: ApprovalMode) {
  updatePreferences({defaultApprovalMode});
}

export function updateBackgroundRunning(allowBackgroundRunning: boolean) {
  updatePreferences({allowBackgroundRunning});
}

export function updateSshBackground(sshBackground: SshBackgroundPreference) {
  updatePreferences({sshBackground});
}

function updatePreferences(patch: Partial<Preferences>) {
  for (const key of Object.keys(patch) as (keyof Preferences)[]) revisions[key]=(revisions[key] ?? 0)+1;
  const preferences = normalizePreferences({...snapshot.preferences,...patch});
  publish({preferences,ready:true,error:''}); cache(preferences);
  const save = window.desktop?.saveState;
  if (save) {
    const keys = Object.keys(patch) as (keyof Preferences)[];
    const settings = Object.fromEntries(keys.map(key=>[key,preferences[key]]));
    for (const key of keys) pending.set(key,preferences[key]);
    void persistStorageMutation(`appearance:${keys.sort().join(',')}`,async()=>{
      await save({settings});
      for (const key of keys) if(pending.get(key)===preferences[key])pending.delete(key);
    }).catch(error=>publish({...snapshot,error:String(error)}));
  }
}
export function startAppearance() {
  let cancelled = false;
  const bridge = window.desktop;
  let request = 0;
  const initialRevisions = {...revisions};
  const hydrate = (settings: unknown, started = {...revisions}) => {
    if (cancelled) return;
    const newer = Object.fromEntries((Object.keys(revisions) as (keyof Preferences)[]).filter(key=>revisions[key]!==started[key]).map(key=>[key,snapshot.preferences[key]]));
    const preferences=normalizePreferences({...normalizePreferences(settings),...newer,...Object.fromEntries(pending)});
    publish({preferences,ready:true,error:''}); cache(preferences);
  };
  const load = async () => {
    if (!bridge?.storageBootstrap) return;
    const current = ++request;
    const started = {...revisions};
    try { const boot = await bridge.storageBootstrap(); if(current===request)hydrate(boot.settings,started); }
    catch(error) {if(!cancelled && current===request)publish({...snapshot,ready:true,error:String(error)});}
  };
  if (bridge?.storageBootstrap) {const initialRequest=++request;void storageBootstrap(bridge).then(boot=>{if(initialRequest===request)hydrate(boot.settings,initialRevisions);}).catch(error=>{if(!cancelled&&initialRequest===request)publish({...snapshot,ready:true,error:String(error)})});}
  else { try { hydrate(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) || '{}')); } catch { hydrate({}); } }
  const stop = bridge?.onPreferencesChanged?.(()=>void load());
  const onStorage = (event: StorageEvent) => { if (!bridge?.storageBootstrap && event.key===APPEARANCE_STORAGE_KEY) { try { hydrate(JSON.parse(event.newValue || '{}')); } catch { hydrate({}); } } };
  window.addEventListener('storage',onStorage);
  return () => { cancelled=true;stop?.();window.removeEventListener('storage',onStorage); };
}
