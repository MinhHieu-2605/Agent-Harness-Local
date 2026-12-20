import { useRef, useState, type FormEvent } from 'react';
import type { ColabModel } from '../../config/colab.config';
import { validLimits, validRepo } from '../../core/services/colabModels.service';
import { useTranslation } from '../../effects/useTranslation.effect';
import { SettingsFormDialog } from '../ui/SettingsFormDialog';
import { OptionMenu } from '../ui/OptionMenu';

interface Props {
  initial?: ColabModel;
  models: ColabModel[];
  onSave: (model: ColabModel) => void;
  onClose: () => void;
  error: string;
}

const formats = [
  {value:'auto', label:'Auto'}, {value:'fp16', label:'FP16'}, {value:'bf16', label:'BF16'},
  {value:'8bit', label:'8-bit'}, {value:'4bit', label:'4-bit'},
];

export function ColabModelDialog({ initial, models, onSave, onClose, error }: Props) {
  const t = useTranslation();
  const [draft, setDraft] = useState<ColabModel>(initial ?? {
    id:'', repo:'', name:'', format:'auto', context:16384, output:4096, tools:false, thinking:false,
  });
  const [validation, setValidation] = useState('');
  const [lookup, setLookup] = useState<'idle'|'loading'|'done'|'failed'>('idle');
  const revision = useRef(0);
  const manual = useRef(new Set<string>());
  function change<K extends keyof ColabModel>(field: K, value: ColabModel[K]) {
    manual.current.add(field);
    if (field === 'repo') {
      revision.current++;
      setLookup('idle');
    }
    setValidation('');
    setDraft(d => ({...d, [field]: value}));
  }

  async function check() {
    const repo = draft.repo.trim();
    if (!validRepo(repo)) { setValidation('Enter a Hugging Face ID such as Qwen/Qwen3-4B.'); return; }
    const request = ++revision.current;
    setLookup('loading');
    try {
      const info = await window.desktop?.colabModelInfo?.(repo);
      if (request !== revision.current) return;
      if (!info) throw new Error();
      setDraft(d => {
        const context = !manual.current.has('context') && info.context && info.context >= 512
          ? Math.min(2097152, info.context) : d.context;
        return {...d, context,
          output: manual.current.has('output') ? d.output : Math.min(4096, Math.floor(context / 4)),
          name: manual.current.has('name') ? d.name : repo.split('/')[1],
          tools: manual.current.has('tools') ? d.tools : info.tools,
          thinking: manual.current.has('thinking') ? d.thinking : info.thinking,
        };
      });
      setLookup('done');
    } catch {
      if (request === revision.current) setLookup('failed');
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const repo = draft.repo.trim();
    if (!validRepo(repo)) return setValidation('Enter a Hugging Face ID such as Qwen/Qwen3-4B.');
    if (!draft.name.trim()) return setValidation('Enter a display name and model ID.');
    if (models.some(m => m.id !== draft.id && m.repo.toLowerCase() === repo.toLowerCase())) {
      return setValidation('This model already exists in this connection.');
    }
    if (!validLimits(draft.context, draft.output)) return setValidation('Output must be smaller than the context window.');
    onSave({...draft, repo, name:draft.name.trim(), id:draft.id || 'apex-colab-user-' + crypto.randomUUID()});
  }

  return <SettingsFormDialog title={initial ? 'Edit Colab model' : 'Add Colab model'} busy={false}
    submitDisabled={lookup === 'loading'} error={validation || error} onClose={onClose} onSubmit={submit}>
    <div className="ui-field">
      <label htmlFor="colab-repo">Hugging Face Model ID</label>
      <div className="model-connection-row">
        <input id="colab-repo" name="colab-repo" className="ui-input" required spellCheck={false} autoCapitalize="none"
          placeholder="Qwen/Qwen3-4B" maxLength={193} value={draft.repo}
          onChange={e => change('repo', e.target.value)}
          onBlur={e => { if (lookup === 'idle' && manual.current.has('repo') && validRepo(draft.repo.trim()) &&
            e.relatedTarget?.tagName !== 'BUTTON') void check(); }} />
        <button type="button" className="ui-button" onClick={() => void check()} disabled={lookup === 'loading'}>
          {t(lookup === 'loading' ? 'Checking' : 'Check')}
        </button>
      </div>
      <p className="model-form-hint" role="status">{t(lookup === 'failed' ? 'Could not read public metadata. Enter settings manually.'
        : lookup === 'done' ? 'Metadata found. Review the suggested settings before saving.'
        : 'Read public settings from Hugging Face. Weights are downloaded only on connection.')}</p>
    </div>
    <div className="model-form-row">
      <label className="ui-field"><span>{t('Display name')}</span>
        <input className="ui-input" name="colab-name" required maxLength={100} value={draft.name}
          onChange={e => change('name',e.target.value)}/></label>
      <div className="ui-field"><span>{t('Load format')}</span>
        <OptionMenu id="colab-format" label={t('Load format')} value={draft.format} options={formats}
          onChange={value => change('format', value as ColabModel['format'])}/></div>
    </div>
    <div className="model-form-row">
      {(['context','output'] as const).map(field => <label key={field} className="ui-field">
        <span>{t(field === 'context' ? 'Context window (tokens)' : 'Max output tokens')}</span>
        <input type="number" name={'colab-'+field} className="ui-input" min={field === 'context' ? 512 : 1}
          max={field === 'context' ? 2097152 : 65536} required value={draft[field] || ''}
          onChange={e => change(field, Number(e.target.value))}/>
      </label>)}
    </div>
    {(['thinking','tools'] as const).map(field => <label key={field} className="model-capability">
      <input type="checkbox" className="ui-checkbox" checked={draft[field]} onChange={e => change(field, e.target.checked)}/>
      {t(field === 'thinking' ? 'Supports Thinking' : 'Supports tool calling')}
    </label>)}
  </SettingsFormDialog>;
}
