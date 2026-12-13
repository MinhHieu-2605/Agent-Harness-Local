// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Giao thức giữa hai cửa sổ Mã nguồn ===
import type { CodeEditorMode, OpenCodeFile } from './folder.config';

export interface CodeWindowSnapshot {
  revision: number;
  acknowledgedEdit: number;
  files: OpenCodeFile[];
  activeId: string | null;
  mode: CodeEditorMode;
}

export type CodeWindowAction =
  | { kind: 'edit'; id: string; draft: string; sequence: number }
  | { kind: 'select' | 'close' | 'reload' | 'save'; id: string }
  | { kind: 'mode'; mode: CodeEditorMode }
  | { kind: 'dock' };
