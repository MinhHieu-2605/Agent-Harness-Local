// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Form model tách riêng khỏi thông tin kết nối ===
import {useId,useState} from 'react';
import type {FormEvent} from 'react';
import {MODEL_FIELD_LIMIT} from '../../config/models.config';
import type {ConfiguredModel,ModelCatalog,TestModel} from '../../config/models.config';
import {useTranslation} from '../../effects/useTranslation.effect';
import {SettingsFormDialog} from '../ui/SettingsFormDialog';
import {OptionMenu} from '../ui/OptionMenu';
import {Icon} from '../ui/Icon';
import {ModelProbeButton} from './ModelProbeButton';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Model ID thật do người dùng khai báo, không có dữ liệu mẫu ===
interface Props {initial?:ConfiguredModel;catalog:ModelCatalog;busy:boolean;error:string;onSave:(value:ConfiguredModel)=>Promise<void>;onClose:()=>void;onTest?:TestModel;onAddConnection:(draft:ConfiguredModel)=>void;}
export function ModelEntryDialog({initial,catalog,busy,error,onSave,onClose,onAddConnection,onTest}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chỉnh bản nháp đến khi nhấn Lưu ===
 const [draft,setDraft]=useState<ConfiguredModel>(initial??{id:'',connectionId:catalog.connections[0]?.id??'',modelId:'',name:'',thinking:false}),[validation,setValidation]=useState('');
 const id=useId(),t=useTranslation();
 const connection=catalog.connections.find(c=>c.id===draft.connectionId);
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Không cho trùng model trong cùng server ===
 function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!catalog.connections.some(c=>c.id===draft.connectionId)){setValidation('Add a connection before saving a model.');return;}if(!draft.name.trim()||!draft.modelId.trim()){setValidation('Enter a display name and model ID.');return;}if(catalog.models.some(m=>m.id!==draft.id&&m.connectionId===draft.connectionId&&m.modelId===draft.modelId.trim())){setValidation('This model already exists in this connection.');return;}void onSave(draft);}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Thinking chỉ bật được cho model được khai báo hỗ trợ ===
 return <SettingsFormDialog title={initial?.id?'Edit model':'Add model'} busy={busy} submitDisabled={!catalog.connections.length} error={validation||error} onClose={onClose} onSubmit={submit}>
  <div className="ui-field"><label htmlFor={`${id}-connection`}>{t('Connection')}</label><div className="model-connection-row">{catalog.connections.length>0&&<OptionMenu id={`${id}-connection`} label={t('Connection')} value={draft.connectionId} options={catalog.connections.map(c=>({value:c.id,label:c.name}))} onChange={connectionId=>setDraft(v=>({...v,connectionId}))} />}<button type="button" className="ui-button model-add-connection" onClick={()=>onAddConnection(draft)}><Icon name="plus" />{t('Add connection')}</button></div>{!catalog.connections.length&&<p className="model-form-hint">{t('Add a connection before saving a model.')}</p>}</div>
  <div className="model-form-row"><label className="ui-field"><span>{t('Display name')}</span><input className="ui-input" name="model-name" value={draft.name} required maxLength={MODEL_FIELD_LIMIT} onChange={e=>setDraft(v=>({...v,name:e.target.value}))} /></label>
  <label className="ui-field"><span>Model ID</span><input className="ui-input" name="model-id" value={draft.modelId} required maxLength={MODEL_FIELD_LIMIT} spellCheck={false} autoCapitalize="none" onChange={e=>{setDraft(v=>({...v,modelId:e.target.value}));setValidation('');}} /></label>
  </div>
  <div className="model-field-group"><label className="model-capability"><input type="checkbox" name="model-thinking" checked={draft.thinking} onChange={e=>setDraft(v=>({...v,thinking:e.target.checked}))} /><span>{t('Supports Thinking')}</span></label>
  <p className="model-form-hint">{t('Show Thinking controls in chat.')}</p></div>
  <ModelProbeButton kind="model" signature={JSON.stringify([connection,draft.modelId])} disabled={busy||!connection||!draft.modelId.trim()} onTest={onTest&&connection?()=>onTest({connection,modelId:draft.modelId.trim()}):undefined} />
  <p className="model-form-hint">{t('Short test only. No chat history.')}</p>
 </SettingsFormDialog>;
}
