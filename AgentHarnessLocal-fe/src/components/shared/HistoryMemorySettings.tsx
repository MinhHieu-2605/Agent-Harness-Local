import { useEffect, useId, useState } from 'react';
import { persistStorageMutation } from '../../core/services/sessionPersistence.service';
import { useTranslation } from '../../effects/useTranslation.effect';
import { OptionMenu } from '../ui/OptionMenu';

const KEY = 'historyMemoryMode';
type Mode = 'traditional' | 'store';

export function HistoryMemorySettings() {
  const t = useTranslation();
  const id = useId();
  const desktop = window.desktop;
  const [mode, setMode] = useState<Mode | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = desktop?.storageBootstrap;
    if (!load) return;
    let active = true;
    const refresh = () => {
      void load().then(({ settings }) => {
        if (!active) return;
        setMode(settings[KEY] === 'store' ? 'store' : 'traditional');
        setError('');
      }).catch(() => {
        if (active) setError('Could not load history memory mode.');
      });
    };
    refresh();
    const unsubscribe = desktop?.onPreferencesChanged?.(refresh);
    return () => { active = false; unsubscribe?.(); };
  }, [desktop]);

  async function change(next: string) {
    const save = desktop?.saveState;
    if (!save || !mode || next === mode || (next !== 'traditional' && next !== 'store')) return;
    setSaving(true);
    setError('');
    try {
      await persistStorageMutation(KEY, () => save({ settings: { [KEY]: next } }));
      setMode(next);
    } catch {
      setError('Could not save history memory mode.');
    } finally {
      setSaving(false);
    }
  }

  const label = t('Conversation memory');
  return <div className="general-setting-row history-memory-setting">
    <label htmlFor={id}>{label}</label>
    <div className="history-memory-controls">
      <OptionMenu id={id} label={label} value={mode ?? 'traditional'} disabled={!mode || saving}
        options={[
          { value: 'traditional', label: t('Traditional memory') },
          { value: 'store', label: t('Memory store') },
        ]} onChange={change} />
      {mode && <p className="appearance-description">{t(mode === 'store'
        ? 'The AI requests cards from past turns when needed.'
        : 'Apex includes prior turns automatically.')}</p>}
      {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
    </div>
  </div>;
}
