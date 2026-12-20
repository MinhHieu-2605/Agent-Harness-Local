// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Định dạng phiên và cấu hình tĩnh của Colab ===
export const COLAB_HOME = 'https://colab.research.google.com/';
export const COLAB_NOTEBOOK_KEY = 'apex-local:colab-notebook-id';
export const COLAB_STATUS_INTERVAL_MS = 1000;
export const COLAB_GPU_MODEL = {
  id: 'apex-colab-gpu-qwen3-1-7b',
  name: 'Qwen3 1.7B · Colab GPU',
  repo: 'Qwen/Qwen3-1.7B',
  thinking: true,
} as const;

export const COLAB_GPU_MODELS = [
  COLAB_GPU_MODEL,
  ...['0.6B', '4B', '8B'].map(size => ({
    id: 'apex-colab-gpu-qwen3-' + size.toLowerCase().replace('.', '-'),
    name: 'Qwen3 ' + size + ' · Colab GPU',
    repo: 'Qwen/Qwen3-' + size,
    thinking: true,
  })),
];

export function isColabModel(id?: string) {
  return !!id?.startsWith('apex-colab-user-') || COLAB_GPU_MODELS.some(model => model.id === id);
}

export interface ColabModel {
  id: string;
  name: string;
  repo: string;
  format: 'auto' | 'fp16' | 'bf16' | '8bit' | '4bit';
  context: number;
  output: number;
  thinking: boolean;
  tools: boolean;
}
export interface ColabMcpStatus {
  appliedModels?: ColabModel[];
  loadedModels?: string[] | null;
  phase: 'idle' | 'starting' | 'waiting' | 'connected' | 'disconnected' | 'error';
  connectedAt?: number | null;
  notebook?: 'loading' | 'ready' | 'error' | null;
  model?: 'checking' | 'ready' | 'needsModel' | 'timeout' | 'error' | null;
  error?: string | null;
}
export const COLAB_NOTEBOOK_ID = /^[A-Za-z0-9_-]{1,200}$/;
