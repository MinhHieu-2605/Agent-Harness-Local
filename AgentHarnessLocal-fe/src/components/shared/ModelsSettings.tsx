// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hai bảng gọn và các cửa sổ con độc lập ===
import {useState} from 'react';
import type {ChatModel} from '../../config/chat.config';
import {useColabModels} from '../../core/services/colabModels.service';
import {ModelPreviewChat} from './ModelPreviewChat';
import {MAX_CONFIGURED_MODELS,MAX_MODEL_CONNECTIONS,MODEL_PROTOCOLS} from '../../config/models.config';
import type {ConfiguredModel,ModelCatalog,ModelConnection,PreviewModelReply,TestConnection,TestModel} from '../../config/models.config';
import {normalizeCatalog,removeConnection} from '../../core/utils/models.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
import {ConfirmDeleteDialog} from '../ui/ConfirmDeleteDialog';
import {ModelConnectionDialog} from './ModelConnectionDialog';
import {ModelEntryDialog} from './ModelEntryDialog';
import {ColabModelsSettings} from './ColabModelsSettings';
import type {ColabModelsSettingsProps} from './ColabModelsSettings';
import {ModelTimeoutSettings} from './ModelTimeoutSettings';
import type {OptionalModelSetting} from './ModelTimeoutSettings';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ giữ trạng thái cửa sổ, dữ liệu thật nhận từ trang ===
interface Props {catalog:ModelCatalog;ready:boolean;saving:boolean;error:string;onChange:(value:ModelCatalog)=>Promise<void>;onTestConnection?:TestConnection;onTestModel?:TestModel;onPreviewReply?:PreviewModelReply;colab?:ColabModelsSettingsProps;modelTimeout?:OptionalModelSetting;toolCallLimit?:OptionalModelSetting;}
type WindowState={kind:'connection';value?:ModelConnection;pendingModel?:ConfiguredModel}|{kind:'model';value?:ConfiguredModel}|{kind:'delete-connection';value:ModelConnection}|{kind:'delete-model';value:ConfiguredModel}|null;
export function ModelsSettings({catalog,ready,saving,error,onChange,onTestConnection,onTestModel,onPreviewReply,colab,modelTimeout,toolCallLimit}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chỉ một cửa sổ con hiển thị mỗi lần ===
 const [window,setWindow]=useState<WindowState>(null),t=useTranslation();
 // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Dùng chung danh sách mô hình trong ô thử ===
 const previewConnections = new Map(catalog.connections.map(connection => [connection.id, connection.name]));
 const previewModels: ChatModel[] = catalog.models
   .filter(model => previewConnections.has(model.connectionId))
   .map(model => ({id: model.id, name: model.name, provider: previewConnections.get(model.connectionId)}));
 const colabModels = useColabModels();
 if (colab) {
   for (const model of colabModels) {
     const loaded = colab.status.loadedModels?.includes(model.repo);
     previewModels.push({
       ...model,
       provider: 'Google Colab',
       unavailableReason: colab.status.phase !== 'connected' ? 'Not connected'
         : loaded === false ? 'Not ready' : undefined,
     });
   }
 }
 const availableModels = previewModels.filter(model => !model.unavailableReason);
 const defaultPreviewModel = availableModels.find(model => model.id === catalog.defaultModelId) ?? availableModels[0];
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Hủy bỏ bản nháp; lỗi lưu giữ form để thử lại ===
 function close(){setWindow(null);}
 async function save(value:ModelCatalog){try{await onChange(normalizeCatalog(value));return true;}catch{return false;}}
 async function saveConnection(value:ModelConnection){const next={...value,id:value.id||crypto.randomUUID()};if(await save({...catalog,connections:[...catalog.connections.filter(c=>c.id!==next.id),next]})){if(window?.kind==='connection'&&window.pendingModel)setWindow({kind:'model',value:{...window.pendingModel,connectionId:next.id}});else close();}}
 async function saveModel(value:ConfiguredModel){const next={...value,id:value.id||crypto.randomUUID()};if(await save({...catalog,models:[...catalog.models.filter(m=>m.id!==next.id),next]}))close();}
 async function confirmDelete(){const next=window?.kind==='delete-connection'?removeConnection(catalog,window.value.id):window?.kind==='delete-model'?{...catalog,models:catalog.models.filter(m=>m.id!==window.value.id)}:null;if(next&&await save(next))close();}
 function makeDefault(id:string){void onChange({...catalog,defaultModelId:id}).catch(()=>{});}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Không đưa key ra bảng, không báo kết nối thành công giả ===
 return <div className="models-settings" aria-busy={!ready||saving}>
  {!ready&&<p role="status">{t('Loading preferences…')}</p>}
  <section className="models-section" aria-label={t('API connections')}><header className="models-section-actions"><button type="button" className="ui-button" disabled={!ready||saving||catalog.connections.length>=MAX_MODEL_CONNECTIONS} onClick={()=>setWindow({kind:'connection'})}><Icon name="plus" />{t('Add connection')}</button></header>
   <div className="models-section-frame">{catalog.connections.length===0?<div className="models-empty"><Icon name="file-key" /><p>{t('No API connections yet.')}</p><span>{t('Add a connection to get started.')}</span></div>:<div className="models-table-scroll"><table className="models-table" aria-label={t('API connections')}><thead><tr><th>{t('Connection')}</th><th>{t('API format')}</th><th>{t('Actions')}</th></tr></thead><tbody>{catalog.connections.map(c=><tr key={c.id}><td><strong>{c.name}</strong><span>{c.baseUrl}</span><small>{t(c.location==='cloud'?'Cloud':'Local / self-hosted')} · {t(c.auth==='none'?'No authentication':'Authentication configured')}</small></td><td>{MODEL_PROTOCOLS.find(p=>p.value===c.protocol)?.label??c.protocol}</td><td><div className="model-row-actions"><button type="button" className="ui-icon-button" aria-label={`${t('Edit connection')}: ${c.name}`} data-tooltip={t('Edit connection')} disabled={saving} onClick={()=>setWindow({kind:'connection',value:c})}><Icon name="edit" /></button><button type="button" className="ui-icon-button model-delete" aria-label={`${t('Delete connection')}: ${c.name}`} data-tooltip={t('Delete connection')} disabled={saving} onClick={()=>setWindow({kind:'delete-connection',value:c})}><Icon name="trash" /></button></div></td></tr>)}</tbody></table></div>}</div>
  </section>
  <section className="models-section" aria-label={t('Available models')}><header className="models-section-actions"><button type="button" className="ui-button" disabled={!ready||saving||catalog.models.length>=MAX_CONFIGURED_MODELS} onClick={()=>setWindow({kind:'model'})}><Icon name="plus" />{t('Add model')}</button></header>
   <div className="models-section-frame">{!catalog.models.length?<div className="models-empty"><Icon name="file-code" /><p>{t('No models configured.')}</p><span>{t('Add an API connection, then enter a model ID.')}</span></div>:<div className="models-table-scroll"><table className="models-table model-catalog-table" aria-label={t('Available models')}><thead><tr><th>{t('Model')}</th><th>{t('Capabilities')}</th><th><span className="model-catalog-action-heading">{t('Actions')}</span></th></tr></thead><tbody>{catalog.models.map(m=><tr key={m.id}><td><strong>{m.name}{catalog.defaultModelId===m.id&&<small className="model-default">{t('Default')}</small>}</strong><span>{m.modelId}</span><small>{catalog.connections.find(c=>c.id===m.connectionId)?.name}</small></td><td>{t(m.thinking?'Thinking supported':'Standard')}</td><td><div className="model-row-actions"><button type="button" className="ui-icon-button" aria-label={`${t('Set as default')}: ${m.name}`} data-tooltip={t('Set as default')} aria-pressed={catalog.defaultModelId===m.id} disabled={saving} onClick={()=>makeDefault(m.id)}><Icon name={catalog.defaultModelId===m.id?'check':'star'} /></button><button type="button" className="ui-icon-button" aria-label={`${t('Edit model')}: ${m.name}`} data-tooltip={t('Edit model')} disabled={saving} onClick={()=>setWindow({kind:'model',value:m})}><Icon name="edit" /></button><button type="button" className="ui-icon-button model-delete" aria-label={`${t('Delete model')}: ${m.name}`} data-tooltip={t('Delete model')} disabled={saving} onClick={()=>setWindow({kind:'delete-model',value:m})}><Icon name="trash" /></button></div></td></tr>)}</tbody></table></div>}</div>
  </section>
  {colab && <ColabModelsSettings {...colab} />}
  {modelTimeout && toolCallLimit && <ModelTimeoutSettings timeout={modelTimeout} limit={toolCallLimit} />}
  {ready && onPreviewReply && <ModelPreviewChat models={previewModels}
    defaultModelId={defaultPreviewModel?.id ?? ''} onSend={onPreviewReply} />}
  {error&&<p className="ui-field-error" role="alert">{t(error)}</p>}
  {window?.kind==='connection'&&<ModelConnectionDialog onTest={onTestConnection} initial={window.value} busy={saving} error={error} onSave={saveConnection} onClose={()=>{if(window.pendingModel)setWindow({kind:'model',value:window.pendingModel});else close();}} />}
  {window?.kind==='model'&&<ModelEntryDialog onTest={onTestModel} initial={window.value} catalog={catalog} busy={saving} error={error} onAddConnection={draft=>setWindow({kind:'connection',pendingModel:draft})} onSave={saveModel} onClose={close} />}
  {(window?.kind==='delete-connection'||window?.kind==='delete-model')&&<ConfirmDeleteDialog title={window.kind==='delete-connection'?'Delete connection?':'Delete model?'} confirmLabel="Delete" name={window.value.name} description={window.kind==='delete-connection'?'Models belonging to this connection will also be removed.':'This action cannot be undone.'} onConfirm={confirmDelete} onClose={close} />}
 </div>;
}
