// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Danh mục nhận trạng thái chọn qua props ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useId, useState } from 'react';
import { SETTINGS_GROUPS, SETTINGS_SECTIONS } from '../../config/settings.config';
import type { SettingsSectionId } from '../../config/settings.config';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Layout điều phối mục đang chọn ===
interface SettingsSidebarProps { activeId: SettingsSectionId; onSelect: (id: SettingsSectionId) => void; }

export function SettingsSidebar({ activeId, onSelect }: SettingsSidebarProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Từ khóa chỉ phục vụ giao diện danh mục ===
  const [query, setQuery] = useState('');
  const groupId = useId();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lọc trước khi render, bỏ nhóm không có kết quả ===
  const term = query.trim().toLowerCase();
  const sections = SETTINGS_SECTIONS.filter((section) => `${t(section.label)} ${t(section.group)} ${section.label} ${section.group}`.toLowerCase().includes(term));
  const groups = SETTINGS_GROUPS.map((label) => ({ label, items: sections.filter((section) => section.group === label) })).filter((group) => group.items.length);
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Xóa tìm kiếm không thay đổi mục đang chọn ===
  function clearSearch() { setQuery(''); }
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tiêu đề và tìm kiếm cố định, danh mục cuộn riêng ===
  return <>
    <div className="chat-panel-heading"><h1>{t("Settings")}</h1></div>
    <div className="settings-search"><Icon name="search" /><input type="search" aria-label={t("Search settings")} placeholder={t("Search settings")} value={query} onChange={(event) => setQuery(event.target.value)} />{query && <button className="ui-icon-button" type="button" onClick={clearSearch} aria-label={t("Clear search")} data-tooltip={t("Clear search")}><Icon name="close" /></button>}</div>
    <nav className="settings-navigation" aria-label={t("Settings categories")}>
      {groups.map((group, index) => <section className="settings-group" key={group.label} aria-labelledby={`${groupId}-${index}`}>
        <h2 id={`${groupId}-${index}`}>{t(group.label)}</h2>
        {group.items.map((section) => <button key={section.id} type="button" className="settings-item" data-settings-section={section.id} aria-current={activeId === section.id ? 'page' : undefined} onClick={() => onSelect(section.id)}><Icon name={section.icon} /><span>{t(section.label)}</span></button>)}
      </section>)}
      {!groups.length && <p className="settings-search-empty" role="status">{t("No settings found.")}</p>}
    </nav>
  </>;
}
