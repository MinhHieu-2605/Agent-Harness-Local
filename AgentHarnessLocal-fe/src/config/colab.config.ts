// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Định dạng phiên và cấu hình tĩnh của Colab ===
export const COLAB_HOME = 'https://colab.research.google.com/';
export const COLAB_NOTEBOOK_KEY = 'apex-local:colab-notebook-id';
export const COLAB_STATUS_INTERVAL_MS = 1000;
export const COLAB_GPU_MODEL = {
  id: 'apex-colab-gpu-qwen3-1-7b',
  name: 'Qwen3 1.7B · Colab GPU',
  thinking: true,
} as const;

export interface ColabMcpStatus {
  phase: 'idle' | 'starting' | 'waiting' | 'connected' | 'disconnected' | 'error';
  connectedAt?: number | null;
  notebook?: 'loading' | 'ready' | 'error' | null;
  model?: 'checking' | 'ready' | 'needsModel' | 'timeout' | 'error' | null;
  error?: string | null;
}
export const COLAB_NOTEBOOK_ID = /^[A-Za-z0-9_-]{1,200}$/;
