// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Đọc và ghi tùy chọn qua kho cục bộ ===
import { useEffect, useState } from 'react';
import { MAX_MODEL_SETTING_VALUE } from '../../config/models.config';
import { persistStorageMutation } from '../services/sessionPersistence.service';

export function useOptionalModelSetting(key: string, loadError: string, saveError: string, legacyKey?: string) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ bản nháp cùng giá trị đã lưu ===
  const desktop = typeof window === 'undefined' ? undefined : window.desktop;
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chấp nhận ô trống hoặc số giây nguyên dương ===
  const value = draft === null ? null : Number(draft);
  const canSave = ready && !saving && draft !== saved && (value === null ||
    (Number.isInteger(value) && value >= 1 && value <= MAX_MODEL_SETTING_VALUE));

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Đọc giá trị hiện hành mỗi khi mở phần Mô hình ===
  useEffect(() => {
    if (!desktop?.storageBootstrap) return;
    let active = true;
    void desktop.storageBootstrap().then(({ settings }) => {
      if (!active) return;
      const stored = legacyKey && !Object.hasOwn(settings, key) ? settings[legacyKey] : settings[key];
      const loaded = typeof stored === 'number' ? String(stored) : null;
      setSaved(loaded);
      setDraft(loaded);
      setReady(true);
    }).catch(() => {
      if (active) setError(loadError);
    });
    return () => { active = false; };
  }, [desktop, key, legacyKey, loadError]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Ghi giá trị cho các lượt gọi mô hình sau ===
  // Lưu null khi người dùng xóa số giây.
  async function save() {
    const saveState = desktop?.saveState;
    if (!canSave || !saveState) return;
    setSaving(true);
    setError('');
    try {
      await persistStorageMutation(key, () => saveState({ settings: { [key]: value } }));
      const normalized = value === null ? null : String(value);
      setSaved(normalized);
      setDraft(normalized);
    } catch {
      setError(saveError);
    } finally {
      setSaving(false);
    }
  }

  return desktop?.storageBootstrap && desktop.saveState
    ? { draft, ready, saving, canSave, error, onChange: setDraft, onSave: save }
    : undefined;
}
