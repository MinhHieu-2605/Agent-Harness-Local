// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: URL, danh mục và các khối giao diện cài đặt ===
import { useSearchParams } from 'react-router-dom';
import { testConnection, testModel } from '../../api/models.api';
import { useAppearance } from '../../core/hooks/useAppearance.hook';
import { LEGACY_COLAB_MODEL_TIMEOUT_KEY, MODEL_TIMEOUT_KEY, TOOL_CALL_LIMIT_KEY } from '../../config/models.config';
import { useOptionalModelSetting } from '../../core/hooks/useOptionalModelSetting.hook';
import { useColabModelConnection } from '../../core/hooks/useColabConnection.hook';
import { useModelCatalog } from '../../core/hooks/useModelCatalog.hook';
import { getSettingsSection } from '../../core/utils/settings.util';
import { AppearanceSettings } from '../../components/shared/AppearanceSettings';
import { ModelsSettings } from '../../components/shared/ModelsSettings';
import { PermissionsSettings } from '../../components/shared/PermissionsSettings';
import { PersonalizationSettings } from '../../components/shared/PersonalizationSettings';
import { useTranslation } from '../../effects/useTranslation.effect';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Danh mục đã nạp trong cài đặt ===
type ModelCatalogState = ReturnType<typeof useModelCatalog>;

export function SettingsPage() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Giữ điều hướng Back/Forward và đọc cấu hình ===
  const [params] = useSearchParams();
  const { preferences, ready, error, updateAppearance, updateDefaultApprovalMode } = useAppearance();
  const t = useTranslation();
  const models = useModelCatalog();

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chuẩn hóa mục không tồn tại ===
  const section = getSettingsSection(params.get('section'));

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Ghép đúng mục cài đặt theo URL ===
  return <section className="settings-content" aria-labelledby="settings-section-title">
    <h1 id="settings-section-title">{t(section.label)}</h1>
    {section.id === 'appearance' && <AppearanceSettings key={`${ready}-${preferences.dayStart}-${preferences.nightStart}`} preferences={preferences} ready={ready} error={error} onChange={updateAppearance} />}
    {section.id === 'personalization' && <PersonalizationSettings colors={preferences} ready={ready} error={error} onChange={updateAppearance} />}
    {section.id === 'permissions' && <PermissionsSettings value={preferences.defaultApprovalMode} ready={ready} error={error} onChange={updateDefaultApprovalMode} />}
    {section.id === 'models' && <ModelSettingsSection models={models} />}
  </section>;
}

function ModelSettingsSection({ models }: { models: ModelCatalogState }) {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Theo dõi Colab trong thời gian bảng đang hiện ===
  const colab = useColabModelConnection();
  const modelTimeout = useOptionalModelSetting(MODEL_TIMEOUT_KEY, 'Could not load the model wait time.',
    'Could not save the model wait time.', LEGACY_COLAB_MODEL_TIMEOUT_KEY);
  const toolCallLimit = useOptionalModelSetting(TOOL_CALL_LIMIT_KEY, 'Could not load the tool call limit.',
    'Could not save the tool call limit.');

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Truyền dữ liệu và thao tác vào bảng ===
  return <ModelsSettings catalog={models.catalog} ready={models.ready} saving={models.saving} error={models.error}
    onChange={models.updateModelCatalog} onTestConnection={testConnection} onTestModel={testModel} colab={colab}
    modelTimeout={modelTimeout} toolCallLimit={toolCallLimit} />;
}
