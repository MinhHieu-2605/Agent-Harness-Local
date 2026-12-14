// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Ghép capability dự án với trích dẫn đã xác thực ===
import { readFilePreview, reopenFileWorkspace } from '../../api/filePreview.api';
import type { CodeFileContent, CodeFileSource } from '../../config/folder.config';
import { createProjectSourceFile } from '../utils/projectSource.util';

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Đọc nguồn trích dẫn đúng dự án ===
// Dựng lại đường dẫn từ trích dẫn trước khi xin capability đọc.
export async function readProjectSource(source: CodeFileSource): Promise<CodeFileContent> {
  const scopedSource = source.projectId && source.citation ? createProjectSourceFile(source.projectId, source.citation) : null;
  if (!scopedSource?.projectId) throw new Error('Could not open project source.');
  const workspaceId = await reopenFileWorkspace(scopedSource.projectId);
  return readFilePreview({ ...scopedSource, workspaceId });
}
