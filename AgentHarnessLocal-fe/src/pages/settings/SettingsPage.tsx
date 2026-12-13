import {testConnection,testModel} from '../../api/models.api';
// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: URL giữ mục đang chọn để hỗ trợ Back/Forward ===
import { useSearchParams } from 'react-router-dom';
import { getSettingsSection } from '../../core/utils/settings.util';
import { useAppearance } from '../../core/hooks/useAppearance.hook';
import {ModelsSettings} from '../../components/shared/ModelsSettings';
import {useModelCatalog} from '../../core/hooks/useModelCatalog.hook';
import { PersonalizationSettings } from '../../components/shared/PersonalizationSettings';
import { PermissionsSettings } from '../../components/shared/PermissionsSettings';
import { AppearanceSettings } from '../../components/shared/AppearanceSettings';
import { useTranslation } from '../../effects/useTranslation.effect';

export function SettingsPage() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Đọc danh mục từ điều hướng Settings ===
  const [params] = useSearchParams();
  const {preferences,ready,error,updateAppearance,updateDefaultApprovalMode}=useAppearance();
  const t=useTranslation();
  const models=useModelCatalog();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chuẩn hóa mục không tồn tại ===
  const section = getSettingsSection(params.get('section'));
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Vùng nội dung độc lập với phiên chat ===
  return <section className="settings-content" aria-labelledby="settings-section-title"><h1 id="settings-section-title">{t(section.label)}</h1>{section.id==='appearance' && <AppearanceSettings key={`${ready}-${preferences.dayStart}-${preferences.nightStart}`} preferences={preferences} ready={ready} error={error} onChange={updateAppearance} />}{section.id==='personalization' && <PersonalizationSettings colors={preferences} ready={ready} error={error} onChange={updateAppearance} />}{section.id==='permissions' && <PermissionsSettings value={preferences.defaultApprovalMode} ready={ready} error={error} onChange={updateDefaultApprovalMode} />}{section.id==='models'&&<ModelsSettings catalog={models.catalog} ready={models.ready} saving={models.saving} error={models.error} onChange={models.updateModelCatalog} onTestConnection={testConnection} onTestModel={testModel} />}</section>;
}
