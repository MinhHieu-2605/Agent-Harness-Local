import { useSyncExternalStore } from 'react';
import { COLAB_GPU_MODELS, type ColabModel, type ColabMcpStatus } from '../../config/colab.config';
import type { DesktopBridge } from '../../config/folder.config';

const key = 'apex-local:colab-models-v1';
const event = 'apex-colab-models-changed';
const presets: ColabModel[] = COLAB_GPU_MODELS.map(model => ({
  ...model, format: 'fp16', context: 16384, output: 4096, tools: true,
}));
export function validRepo(repo: string) {
  const parts = repo.split('/');
  return parts.length === 2 && parts.every(part =>
    /^[\w][\w.-]{0,95}$/.test(part) && !/[.-]$|\.\.|--/.test(part));
}
export function validLimits(context: number, output: number) {
  return Number.isInteger(context) && context >= 512 && context <= 2097152 &&
    Number.isInteger(output) && output > 0 && output < context && output <= 65536;
}
function snapshot() {
  try { return window.localStorage.getItem(key) || ''; } catch { return ''; }
}
function subscribe(update: () => void) {
  window.addEventListener(event, update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener(event, update);
    window.removeEventListener('storage', update);
  };
}
export function useColabModels(): ColabModel[] {
  const raw = useSyncExternalStore(subscribe, snapshot, () => '');
  if (!raw) return presets;
  try {
    const entries: ColabModel[] = JSON.parse(raw);
    return presets.concat(entries.filter(m => m.id.startsWith('apex-colab-user-') && validRepo(m.repo) &&
      validLimits(m.context, m.output) && typeof m.name === 'string'));
  } catch { return presets; }
}
export function saveColabModels(models: ColabModel[]) {
  window.localStorage.setItem(key, JSON.stringify(models.filter(m => m.id.startsWith('apex-colab-user-'))));
  window.dispatchEvent(new Event(event));
}

export function needsUpdate(selected: ColabModel[], status: ColabMcpStatus) {
  const loaded = status.loadedModels ?? [];
  return loaded.length !== selected.length || selected.some(m => {
    if (!loaded.includes(m.repo)) return true;
    const applied = status.appliedModels?.find(a => a.id === m.id);
    return applied ? Object.keys(m).some(k => applied[k as keyof ColabModel] !== m[k as keyof ColabModel])
      : m.id.startsWith('apex-colab-user-');
  });
}

// Wait for pairing and notebook creation before submitting the selected set once.
export async function connectSelection(desktop: DesktopBridge, notebookId: string | undefined,
  models: ColabModel[], progress: (status: ColabMcpStatus) => void, loading: () => void) {
  if (!models.length || !desktop.connectColab || !desktop.colabStatus || !desktop.checkColabModel) {
    throw new Error('Colab unavailable');
  }
  let next = await desktop.connectColab(notebookId, true, models);
  progress(next);
  while (next.phase === 'starting' || next.phase === 'waiting' ||
    (next.phase === 'connected' && next.notebook === 'loading')) {
    await new Promise(resolve => setTimeout(resolve, 500));
    next = await desktop.colabStatus();
    progress(next);
  }
  if (next.phase !== 'connected' || next.notebook === 'error') return next;
  loading();
  return desktop.checkColabModel(models);
}

const selectionKey = 'apex-local:colab-model-selection';
function selectionSnapshot() {
  try { return window.localStorage.getItem(selectionKey) ?? ''; } catch { return ''; }
}
function selectedIds(models: ColabModel[], raw: string) {
  try {
    const ids = JSON.parse(raw);
    if (Array.isArray(ids)) return models.filter(m => ids.includes(m.id)).map(m => m.id);
  } catch { /* Use defaults on the first run. */ }
  return models.slice(0, 2).map(m => m.id);
}
export function savedSelection(models: ColabModel[]) {
  return selectedIds(models, selectionSnapshot());
}
export function saveSelection(ids: string[]) {
  try { window.localStorage.setItem(selectionKey, JSON.stringify(ids)); } catch { return; }
  window.dispatchEvent(new Event(event));
}
export function useSelectedColabModels() {
  const models = useColabModels();
  const raw = useSyncExternalStore(subscribe, selectionSnapshot, () => '');
  const ids = selectedIds(models, raw);
  return models.filter(model => ids.includes(model.id));
}

export function selectionSource(models: ColabModel[]) {
  const lines = ['#@title 3. Choose models', '# Apex Local: choose-models', 'MODEL_IDS = ['];
  for (const model of models) lines.push('    ' + JSON.stringify(model.repo) + ',');
  const overrides = models.filter(m => m.format !== 'fp16').map(m => JSON.stringify(m.repo) + ': ' + JSON.stringify(m.format));
  lines.push(']', 'APEX_MODEL_IDS = MODEL_IDS.copy()', 'APEX_FORMATS = {' + overrides.join(', ') + '}');
  lines.push('if not MODEL_IDS:', '    raise ValueError("Select at least one model.")');
  return lines.join('\n');
}
