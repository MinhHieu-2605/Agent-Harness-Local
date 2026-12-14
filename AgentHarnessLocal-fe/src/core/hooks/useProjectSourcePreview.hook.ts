// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Trạng thái tệp và dịch vụ đọc trích dẫn ===
import { useEffect, useState } from 'react';
import type { CodeFileSource, OpenCodeFile } from '../../config/folder.config';
import type { ProjectSourceLine } from '../../config/projectAnalysis.config';
import { readProjectSource } from '../services/projectSource.service';
import { createProjectSourceFile, loadingCodeFile } from '../utils/projectSource.util';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Mỗi yêu cầu thuộc đúng phiên đã mở hộp thoại ===
interface PreviewRequest { sessionId: string; source: CodeFileSource; }

export function useProjectSourcePreview(sessionId: string | null | undefined) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Yêu cầu hiện hành và phản hồi tương ứng ===
  const [request, setRequest] = useState<PreviewRequest | null>(null);
  const [result, setResult] = useState<{ request: PreviewRequest; file: OpenCodeFile } | null>(null);

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Ẩn bản xem trước khi rời phiên ===
  const current = request && request.sessionId === sessionId ? request : null;
  const file = current ? (result?.request === current ? result.file : loadingCodeFile(current.source, 1)) : undefined;

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Bỏ kết quả nếu đóng hoặc chuyển sang trích dẫn khác ===
  useEffect(() => {
    if (!current) {
      setResult(null);
      return;
    }
    let active = true;
    void load(current, () => active);
    return () => { active = false; };
  }, [current]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Mở và đọc đúng nguồn thuộc phiên ===
  // Cập nhật tệp sau khi dịch vụ xác thực và đọc xong nguồn.
  async function load(entry: PreviewRequest, isActive: () => boolean) {
    const initial = loadingCodeFile(entry.source, 1);
    try {
      const content = await readProjectSource(entry.source);
      if (isActive()) setResult({ request: entry, file: { ...initial, ...content, status: 'ready' } });
    } catch (error) {
      if (isActive()) setResult({ request: entry, file: {
        ...initial, status: 'error', error: error instanceof Error ? error.message : 'Could not open project source.',
      } });
    }
  }

  // Giữ định danh dự án và dòng được dẫn chứng trong yêu cầu.
  function open(projectId: string, citation: ProjectSourceLine) {
    const source = createProjectSourceFile(projectId, citation);
    if (source && sessionId) setRequest({ sessionId, source });
  }

  // Đóng bản xem trước và giải phóng nội dung đã đọc.
  function close() {
    setRequest(null);
    setResult(null);
  }

  return { file, open, close };
}
