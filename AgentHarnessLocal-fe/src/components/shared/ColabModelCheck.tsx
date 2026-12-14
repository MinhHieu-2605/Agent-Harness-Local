// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều khiển bảng và kiểu phép thử ===
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MODEL_PREFLIGHT_STAGES } from '../../config/models.config';
import type { ModelPreflightCheck, TestModelPreflight } from '../../config/models.config';
import { MODELS_SETTINGS_ROUTE } from '../../config/settings.config';
import { modelProbeError } from '../../core/utils/models.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { OptionMenu } from '../ui/OptionMenu';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Danh mục và thao tác kiểm tra do trang cung cấp ===
interface Props {
  models: readonly {id: string; name: string}[];
  ready: boolean;
  onTest?: TestModelPreflight;
}

export function ColabModelCheck({ models, ready, onTest }: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ lựa chọn và phản hồi của bảng kiểm tra ===
  const t = useTranslation();
  const id = useId();
  const [selectedId, setSelectedId] = useState('');
  const [report, setReport] = useState<{modelId:string; checks:ModelPreflightCheck[]} | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(false);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Hiển thị đúng kết quả của model đang chọn ===
  const model = models.find(entry => entry.id === selectedId) ?? models[0];
  const checks = report?.modelId === model?.id ? report?.checks : undefined;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chuyển lựa chọn và gọi callback kiểm tra ===
  function selectModel(nextId: string) {
    setSelectedId(nextId);
    setReport(null);
    setError('');
  }

  async function run() {
    if (!onTest || !ready || !model || request.current) return;
    request.current = true;
    setBusy(true);
    setReport(null);
    setError('');
    try {
      setReport({modelId: model.id, checks: await onTest(model.id)});
    } catch (problem) {
      setError(modelProbeError(problem));
    } finally {
      request.current = false;
      setBusy(false);
    }
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hiện từng phép thử và kết quả ===
  return (
    <section className="colab-model-check" aria-labelledby={`${id}-title`} aria-busy={busy}>
      <div className="colab-action">
        <Icon name="chip" />
        <div>
          <h2 id={`${id}-title`}>{t('Model connection')}</h2>
          <p>{t('Choose a saved Ollama model to check its API.')}</p>
        </div>
        <Link className="ui-button" to={MODELS_SETTINGS_ROUTE}>{t('Open Models')}</Link>
      </div>
      <div className="colab-check-body">
        {!ready && <p role="status">{t('Loading preferences…')}</p>}
        {ready && !model && <p>{t('Add an Ollama connection and Model ID in Models.')}</p>}
        {model && <div className="colab-check-controls">
          <OptionMenu
            id={`${id}-model`}
            label={t('Model')}
            value={model.id}
            options={models.map(entry => ({value: entry.id, label: entry.name}))}
            disabled={busy}
            onChange={selectModel}
          />
          <button type="button" className="ui-button" disabled={!ready || !onTest || busy} onClick={run}>
            <Icon name={busy ? 'history' : 'refresh'} />{t(busy ? 'Testing…' : 'Check model connection')}
          </button>
        </div>}
        <ul className="colab-check-stages" aria-live="polite">
          {MODEL_PREFLIGHT_STAGES.map(stage => {
            const check = checks?.find(result => result.stage === stage.id);
            return <li key={stage.id}>
              <span>{t(stage.label)}</span>
              {check?.error ? (
                <span className="ui-field-error">{t(modelProbeError(check.error))}</span>
              ) : check?.latencyMs !== undefined ? (
                <span className="colab-check-pass"><Icon name="check" />{t('Passed')} · {check.latencyMs} ms</span>
              ) : (
                <span className="colab-check-idle">{t(checks ? 'Skipped' : 'Not checked')}</span>
              )}
            </li>;
          })}
        </ul>
        {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
        {!onTest && <p>{t('Open the desktop app to test model connections.')}</p>}
      </div>
    </section>
  );
}
