// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: API, trạng thái và thành phần của màn Colab ===
import { testModelPreflight } from '../../api/models.api';
import { writeClipboard } from '../../api/clipboard.api';
import { useColabNotebook } from '../../core/hooks/useColabConnection.hook';
import { useModelCatalog } from '../../core/hooks/useModelCatalog.hook';
import { chatModels } from '../../core/utils/models.util';
import { ColabModelCheck } from '../../components/shared/ColabModelCheck';
import { ColabNotebook } from '../../components/shared/ColabNotebook';
import '../../styles/colab.css';

export function ColabPage() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Ghép notebook với danh mục model đã lưu ===
  const notebook = useColabNotebook();
  const { catalog, ready } = useModelCatalog();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chỉ đưa model Ollama vào bảng thử kết nối ===
  const ollama = new Set(catalog.connections
    .filter(connection => connection.protocol.trim().toLowerCase().replace(/[^a-z0-9]/g, '') === 'ollama')
    .map(connection => connection.id));
  const models = chatModels({...catalog, models: catalog.models.filter(model => ollama.has(model.connectionId))});
  const available = typeof window !== 'undefined' && Boolean(window.desktop?.testModelPreflight);

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hai khối giao diện độc lập ===
  return (
    <section className="colab-page" aria-labelledby="colab-title">
      <ColabNotebook {...notebook} onCopyCode={writeClipboard} />
      <ColabModelCheck models={models} ready={ready} onTest={available ? testModelPreflight : undefined} />
    </section>
  );
}
