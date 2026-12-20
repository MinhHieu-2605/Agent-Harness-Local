// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bộ chọn model dùng popover và bàn phím chung ===
import {useEffect,useId,useRef,useState} from 'react';
import type {CSSProperties} from 'react';
import type {ChatModel} from '../../config/chat.config';
import {useColabModels} from '../../core/services/colabModels.service';
import {isColabModel} from '../../config/colab.config';
import {useActionMenuKeyboard} from '../../effects/useActionMenuKeyboard.effect';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ nhận tên và ID model; không nhận API key ===
interface Props {models:readonly ChatModel[];value:string|null;onChange:(id:string)=>void;onManageModels?:()=>void;hideManageModels?:boolean;disabled?:boolean;}
export function ChatModelMenu({models,value,onChange,onManageModels,hideManageModels=false,disabled=false}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Mỗi composer có menu riêng ===
 const id=useId(),menu=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false),t=useTranslation();
 const anchor=`--model-${id.replace(/[^a-zA-Z0-9-]/g,'')}`,selected=models.find(m=>m.id===value);
 const [loaded, setLoaded] = useState<string[] | null>(null);
 const colabModels = useColabModels();
 const hasColab = models.some(model => isColabModel(model.id));
 const options = models.map(model => {
   const colab = colabModels.find(item => item.id === model.id);
   if (!colab || !loaded || loaded.includes(colab.repo) || model.unavailableReason) return model;
   return {...model, unavailableReason:'Not ready'};
 });
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Focus, Escape, mũi tên và cleanup dùng chung ===
 useActionMenuKeyboard(menu,trigger,open);
 useEffect(() => {
   if (!open || !hasColab || !window.desktop?.colabStatus) return;
   let disposed = false;
   void refreshLoadedModels();
   return () => { disposed = true; };

   // Đọc kết quả kiểm tra gần nhất khi mở danh sách mô hình.
   async function refreshLoadedModels() {
     const status = await window.desktop?.colabStatus?.().catch(() => undefined);
     if (!disposed) setLoaded(status?.loadedModels ?? null);
   }
 }, [open, hasColab]);
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn model không gọi API và không làm đổi chiều rộng toolbar ===
 function choose(modelId:string){menu.current?.hidePopover();onChange(modelId);trigger.current?.focus();}
 function manage(){menu.current?.hidePopover();onManageModels?.();}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tên model kèm tên server để phân biệt các endpoint ===
 return <><button type="button" ref={trigger} className="chat-model-menu-trigger" disabled={disabled} aria-label={t('Model')} aria-haspopup="menu" aria-expanded={open} aria-controls={id} popoverTarget={id} data-tooltip={selected?.name??t('No model configured')} style={{anchorName:anchor} as CSSProperties}><Icon name={isColabModel(selected?.id)?'colab':'chip'} /><span>{selected?.name??t('Select model')}</span></button>
  <div ref={menu} id={id} popover="auto" role="menu" aria-label={t('Model')} className="ui-action-menu chat-model-menu" onToggle={e=>setOpen(e.currentTarget.matches(':popover-open'))} style={{positionAnchor:anchor} as CSSProperties}>
   {options.map(m=><button type="button" role="menuitemradio" aria-checked={m.id===value} key={m.id} className="ui-menu-item" disabled={Boolean(m.unavailableReason)} onClick={()=>choose(m.id)}><Icon name={isColabModel(m.id)?'colab':'chip'} /><span>{m.name}{(m.unavailableReason||m.provider)&&<small className="chat-model-provider">{m.unavailableReason?t(m.unavailableReason):m.provider}</small>}</span>{m.id===value&&<Icon name="check" />}</button>)}
   {!hideManageModels&&<button type="button" role="menuitem" className="ui-menu-item model-menu-settings" onClick={manage}><Icon name="plus" /><span>{t('Add model')}</span></button>}
  </div></>;
}
