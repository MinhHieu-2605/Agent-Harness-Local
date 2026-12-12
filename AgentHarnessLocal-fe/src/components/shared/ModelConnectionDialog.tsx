// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ riêng chỉ chứa kết nối API, không dồn form model vào đây ===
import {useId,useState} from 'react';
import type {FormEvent} from 'react';
import {API_KEY_LIMIT,API_URL_LIMIT,MODEL_AUTH_OPTIONS,MODEL_FIELD_LIMIT,MODEL_LOCATIONS,NEW_MODEL_CONNECTION} from '../../config/models.config';
import type {ModelConnection,TestConnection} from '../../config/models.config';
import {connectionError} from '../../core/utils/models.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {SettingsFormDialog} from '../ui/SettingsFormDialog';
import {OptionMenu} from '../ui/OptionMenu';
import {Icon} from '../ui/Icon';
import {ModelProbeButton} from './ModelProbeButton';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Key là dữ liệu local người dùng nhập, không tự gửi tới provider ===
interface Props {initial?:ModelConnection;busy:boolean;error:string;onSave:(value:ModelConnection)=>Promise<void>;onClose:()=>void;onTest?:TestConnection;}
export function ModelConnectionDialog({initial,busy,error,onSave,onClose,onTest}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Hủy đóng form sẽ bỏ bản nháp và trạng thái hiện key ===
 const [draft,setDraft]=useState<ModelConnection>(initial??{...NEW_MODEL_CONNECTION,id:''}),[visible,setVisible]=useState(false),[validation,setValidation]=useState('');
 const id=useId(),t=useTranslation();
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Kiểm tra biểu mẫu trước khi trả dữ liệu cho trang ===
 function field<K extends keyof ModelConnection>(key:K,value:ModelConnection[K]){setDraft(current=>({...current,[key]:value}));setValidation('');}
 function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();const message=connectionError(draft);setValidation(message);if(!message)void onSave({...draft,apiKey:draft.auth==='none'?'':draft.apiKey});}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Địa chỉ cùng máy, LAN và cloud có chung trường Base URL ===
 return <SettingsFormDialog title={initial?'Edit connection':'Add connection'} busy={busy} error={validation||error} onClose={onClose} onSubmit={submit}>
  <label className="ui-field"><span>{t('Connection / provider name')}</span><input className="ui-input" name="connection-name" value={draft.name} required maxLength={MODEL_FIELD_LIMIT} onChange={e=>field('name',e.target.value)} autoFocus placeholder={t('My model server')} /></label>
  <div className="model-form-row"><div className="ui-field"><label htmlFor={`${id}-location`}>{t('Hosting')}</label><OptionMenu id={`${id}-location`} label={t('Hosting')} value={draft.location} options={MODEL_LOCATIONS.map(o=>({...o,label:t(o.label)}))} onChange={v=>field('location',v as ModelConnection['location'])} /></div>
  <label className="ui-field"><span>{t('API format')}</span><input className="ui-input" name="api-format" value={draft.protocol} required maxLength={MODEL_FIELD_LIMIT} spellCheck={false} placeholder="openai / ollama / anthropic" onChange={e=>field('protocol',e.target.value)} /></label></div>
  <div className="model-field-group"><label className="ui-field"><span>Base URL</span><input className="ui-input" name="base-url" type="url" value={draft.baseUrl} required maxLength={API_URL_LIMIT} spellCheck={false} autoCapitalize="none" placeholder="http://192.168.1.10:1234/v1" onChange={e=>field('baseUrl',e.target.value)} /></label>
  <p className="model-form-hint">{t('Local, LAN, VPN or cloud.')}</p></div>
  <div className="ui-field"><label htmlFor={`${id}-auth`}>{t('Authentication')}</label><OptionMenu id={`${id}-auth`} label={t('Authentication')} value={draft.auth} options={MODEL_AUTH_OPTIONS.map(o=>({...o,label:t(o.label)}))} onChange={v=>field('auth',v as ModelConnection['auth'])} /></div>
  {draft.auth!=='none'&&<div className="ui-field"><label htmlFor={`${id}-key`}>{t('API key / token')}</label><div className="model-key-field"><input id={`${id}-key`} name="api-key" className="ui-input" type={visible?'text':'password'} value={draft.apiKey} required maxLength={API_KEY_LIMIT} autoComplete="off" spellCheck={false} autoCapitalize="none" onChange={e=>field('apiKey',e.target.value)} /><button type="button" className="ui-icon-button" aria-label={t(visible?'Hide API key':'Show API key')} data-tooltip={t(visible?'Hide API key':'Show API key')} aria-pressed={visible} onClick={()=>setVisible(v=>!v)}><Icon name={visible?'eye-off':'eye'} /></button></div></div>}
  <ModelProbeButton kind="connection" signature={JSON.stringify(draft)} disabled={busy||!!connectionError(draft)} onTest={onTest?()=>onTest(draft):undefined} />
  <p className="model-form-hint">{t(draft.auth==='none'?'Saved on this device.':'Saved locally. API key hidden by default.')}</p>
 </SettingsFormDialog>;
}
