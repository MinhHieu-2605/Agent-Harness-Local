// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Lưu tùy chọn UI qua hàng đợi native đang có ===
import { APPEARANCE_STORAGE_KEY, DEFAULT_APPEARANCE } from '../../config/appearance.config';
import type { AppearancePreferences } from '../../config/appearance.config';
import { normalizeAppearance } from '../utils/appearance.util';
import { persistStorageMutation, storageBootstrap } from '../services/sessionPersistence.service';

// === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Snapshot bất biến cho các cửa sổ React ===
let snapshot = { preferences: DEFAULT_APPEARANCE, ready: false, error: '' };
let nativeRate:AppearancePreferences['frameRate']|undefined;
let nativeRateQueue:Promise<void>=Promise.resolve();
const listeners = new Set<() => void>();
const pending = new Map<keyof AppearancePreferences, AppearancePreferences[keyof AppearancePreferences]>();
const revisions: Partial<Record<keyof AppearancePreferences, number>> = {};
export const getAppearance = () => snapshot;
export function subscribeAppearance(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function publish(next: typeof snapshot) {
  snapshot=next;
  const apply=window.desktop?.setUiFrameRate,rate=next.preferences.frameRate;
  if(next.ready&&apply&&rate!==nativeRate){nativeRate=rate;nativeRateQueue=nativeRateQueue.catch(()=>{}).then(()=>apply(rate)).catch(error=>{if(snapshot.preferences.frameRate===rate)publish({...snapshot,error:String(error)});});}
  for(const listener of listeners)listener();
}
function cache(preferences: AppearancePreferences) { try { localStorage.setItem(APPEARANCE_STORAGE_KEY,JSON.stringify(preferences)); } catch { /* Native vẫn là nguồn chính khi cache trình duyệt không khả dụng. */ } }

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chỉ ghi trường vừa thay đổi, không ghi đè folderModes ===
export function updateAppearance(patch: Partial<AppearancePreferences>) {
  for (const key of Object.keys(patch) as (keyof AppearancePreferences)[]) revisions[key]=(revisions[key] ?? 0)+1;
  const preferences = normalizeAppearance({...snapshot.preferences,...patch});
  publish({preferences,ready:true,error:''}); cache(preferences);
  const save = window.desktop?.saveState;
  if (save) {
    const keys = Object.keys(patch) as (keyof AppearancePreferences)[];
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
    const newer = Object.fromEntries((Object.keys(revisions) as (keyof AppearancePreferences)[]).filter(key=>revisions[key]!==started[key]).map(key=>[key,snapshot.preferences[key]]));
    const preferences=normalizeAppearance({...normalizeAppearance(settings),...newer,...Object.fromEntries(pending)});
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
