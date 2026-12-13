import type { CodeFileSource, OpenCodeFile } from '../../config/folder.config';
import type { ProjectSourceLine } from '../../config/projectAnalysis.config';
import { normalizeCodeText, getCodeLanguage } from './fileViewer.util';

export function isProjectSourceLine(source: ProjectSourceLine) {
  return source && typeof source.path === 'string' && !/[:\\\x00-\x1f\x7f]/u.test(source.path)
    && source.path.split('/').every(part => part && part !== '.' && part !== '..')
    && Number.isSafeInteger(source.line) && source.line > 0
    && typeof source.anchor === 'string' && !!source.anchor.trim() && !/[\r\n\0]/u.test(source.anchor);
}

export function createProjectSourceFile(projectId: string, source: ProjectSourceLine): CodeFileSource | null {
  if (typeof projectId !== 'string' || !/^[a-zA-Z0-9-]{1,128}$/u.test(projectId) || !isProjectSourceLine(source)) return null;
  return { id: JSON.stringify(['evidence', projectId, source.path]), name: source.path.split('/').at(-1)!,
    path: source.path, relativePath: source.path, projectId, citation: source };
}

export function citedLine(content: string, source: ProjectSourceLine): number | null {
  if (!isProjectSourceLine(source)) return null;
  return normalizeCodeText(content).split('\n')[source.line - 1]?.trim() === source.anchor ? source.line : null;
}

export function loadingCodeFile(source: CodeFileSource, requestId: number): OpenCodeFile {
  return { id: source.id, name: source.name, path: source.path, language: getCodeLanguage(source.name),
    scopeId: source.projectId ?? source.workspaceId ?? 'loose-files', requestId, status: 'loading', content: '', size: 0, encoding: '',
    error: null, citation: source.citation, canSave: !source.citation && Boolean(source.fileId || source.workspaceId) };
}
