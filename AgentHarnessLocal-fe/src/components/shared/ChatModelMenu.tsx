// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bộ chọn model dùng popover và bàn phím chung ===
import {useId,useRef,useState} from 'react';
import type {CSSProperties} from 'react';
import type {ChatModel} from '../../config/chat.config';
import {COLAB_GPU_MODEL} from '../../config/colab.config';
import {useActionMenuKeyboard} from '../../effects/useActionMenuKeyboard.effect';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ nhận tên và ID model; không nhận API key ===
interface Props {models:readonly ChatModel[];value:string|null;onChange:(id:string)=>void;onManageModels?:()=>void;hideManageModels?:boolean;disabled?:boolean;}
export function ChatModelMenu({models,value,onChange,onManageModels,hideManageModels=false,disabled=false}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Mỗi composer có menu riêng ===
 const id=useId(),menu=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false),t=useTranslation();
 const anchor=`--model-${id.replace(/[^a-zA-Z0-9-]/g,'')}`,selected=models.find(m=>m.id===value);
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Focus, Escape, mũi tên và cleanup dùng chung ===
 useActionMenuKeyboard(menu,trigger,open);
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn model không gọi API và không làm đổi chiều rộng toolbar ===
 function choose(modelId:string){menu.current?.hidePopover();onChange(modelId);trigger.current?.focus();}
 function manage(){menu.current?.hidePopover();onManageModels?.();}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tên model kèm tên server để phân biệt các endpoint ===
 return <><button type="button" ref={trigger} className="chat-model-menu-trigger" disabled={disabled} aria-label={t('Model')} aria-haspopup="menu" aria-expanded={open} aria-controls={id} popoverTarget={id} data-tooltip={selected?.name??t('No model configured')} style={{anchorName:anchor} as CSSProperties}><Icon name={selected?.id===COLAB_GPU_MODEL.id?'colab':'chip'} /><span>{selected?.name??t('Select model')}</span></button>
  <div ref={menu} id={id} popover="auto" role="menu" aria-label={t('Model')} className="ui-action-menu chat-model-menu" onToggle={e=>setOpen(e.currentTarget.matches(':popover-open'))} style={{positionAnchor:anchor} as CSSProperties}>
   {models.map(m=><button type="button" role="menuitemradio" aria-checked={m.id===value} key={m.id} className="ui-menu-item" disabled={Boolean(m.unavailableReason)} onClick={()=>choose(m.id)}><Icon name={m.id===COLAB_GPU_MODEL.id?'colab':'chip'} /><span>{m.name}{(m.unavailableReason||m.provider)&&<small className="chat-model-provider">{m.unavailableReason?t(m.unavailableReason):m.provider}</small>}</span>{m.id===value&&<Icon name="check" />}</button>)}
   {!hideManageModels&&<button type="button" role="menuitem" className="ui-menu-item model-menu-settings" onClick={manage}><Icon name="plus" /><span>{t('Add model')}</span></button>}
  </div></>;
}
