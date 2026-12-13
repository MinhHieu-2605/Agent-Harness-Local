// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Native bridge hoặc File/handle đã được người dùng chọn ===
import type { CodeFileContent, CodeFileSource } from '../config/folder.config';
import { IMAGE_MIME_TYPES, MAX_IMAGE_PREVIEW_BYTES, MAX_FILE_PREVIEW_BYTES, MAX_FILE_PREVIEW_LINES } from '../config/file-preview.config';
import { createProjectSourceFile } from '../core/utils/projectSource.util';

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Không gọi network, không ghi file ===
export async function readFilePreview(source: CodeFileSource): Promise<CodeFileContent> {
  if (source.fileId || source.workspaceId) {
    if (!window.desktop?.readFile) throw new Error('Reopen the app to read files.');
    const result = await window.desktop.readFile({ fileId: source.fileId, workspaceId: source.workspaceId, relativePath: source.relativePath });
    if (!result.ok) throw new Error(result.error);
    return result;
  }
  const file = source.browserFile ?? await source.browserHandle?.getFile();
  if (!file) throw new Error('Select this folder again to read the file.');
  const extension = source.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = Object.hasOwn(IMAGE_MIME_TYPES, extension) ? IMAGE_MIME_TYPES[extension as keyof typeof IMAGE_MIME_TYPES] : null;
  const limit = mime && mime !== 'image/svg+xml' ? MAX_IMAGE_PREVIEW_BYTES : MAX_FILE_PREVIEW_BYTES;
  if (file.size > limit) throw new Error(`This file is too large to preview (maximum ${limit / 1024 / 1024} MB).`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > limit) throw new Error(`This file is too large to preview (maximum ${limit / 1024 / 1024} MB).`);
  const image = mime ? { mime, dataUrl: `data:${mime};base64,${encodeBase64(bytes)}` } : undefined;
  if (image && mime !== 'image/svg+xml') return { content: '', size: bytes.length, encoding: '', image };
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8';
  let content: string;
  try { content = new TextDecoder(encoding, { fatal: true }).decode(bytes); }
  catch { throw new Error('This file is not supported UTF-8 or UTF-16 text.'); }
  if (content.includes('\0')) throw new Error('Binary files cannot be shown as code.');
  if (content.split('\n').length > MAX_FILE_PREVIEW_LINES) throw new Error('This file has too many lines to preview.');
  return { content, size: bytes.length, encoding, image };
}

export async function readProjectSource(source: CodeFileSource): Promise<CodeFileContent> {
  const scopedSource = source.projectId && source.citation ? createProjectSourceFile(source.projectId, source.citation) : null;
  if (!scopedSource?.projectId || !window.desktop?.reopenProject) throw new Error('Could not open project source.');
  const { workspaceId } = await window.desktop.reopenProject(scopedSource.projectId);
  if (!workspaceId) throw new Error('Could not open project source.');
  return readFilePreview({ ...scopedSource, workspaceId });
}

// Save chỉ ghi qua capability native đã được cấp, không nhận đường dẫn tùy ý.
export async function saveFilePreview(source: CodeFileSource, content: string, expectedVersion?: string): Promise<CodeFileContent> {
  if (content.length > MAX_FILE_PREVIEW_BYTES) throw new Error('This file is too large to save (maximum 1 MB).');
  if (!source.fileId && !source.workspaceId) throw new Error('Open this file in the Linux app to save changes.');
  if (!window.desktop?.writeFile) throw new Error('Reopen the app to save files.');
  if (!expectedVersion) throw new Error('Reload this file before saving.');
  const result = await window.desktop.writeFile({ fileId: source.fileId, workspaceId: source.workspaceId, relativePath: source.relativePath, content, expectedVersion });
  if (!result.ok) throw new Error(result.error);
  return result;
}

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Encode theo khối, không tạo object URL cần cleanup ===
function encodeBase64(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(binary);
}
