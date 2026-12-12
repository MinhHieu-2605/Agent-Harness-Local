// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Preview thụ động, không truy cập filesystem ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useRef, useState } from 'react';
import { useImageViewport } from '../../effects/useImageViewport.effect';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ render ảnh trong image context, không inline SVG ===
interface ImagePreviewProps { name: string; src: string; active: boolean; }
export function ImagePreview({ name, src, active }: ImagePreviewProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ảnh lỗi vẫn được tải lại khi src thay đổi ===
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chuyển ảnh reset zoom; đổi tab giữ viewport ===
  useImageViewport(viewportRef, imageRef, src);
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nền trong suốt dễ nhận biết, ảnh vừa vùng xem ===
  return <div ref={viewportRef} className="image-preview" hidden={!active} role="region" aria-label={`${t('Image')}: ${name}`}>
    <img ref={imageRef} src={src} alt={name} hidden={failed} onLoad={() => setFailed(false)} onError={() => setFailed(true)} draggable={false} />
    {failed && <p className="code-view-message" role="alert">{t("Unable to display this image.")}</p>}
  </div>;
}
