// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Menu chọn dùng UI app thay cho danh sách xổ hệ điều hành ===
import {useId,useRef,useState} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {useActionMenuKeyboard} from '../../effects/useActionMenuKeyboard.effect';
import {Icon} from './Icon';
import {commitOptionMenu,prepareOptionMenu} from '../../effects/optionMenu.effect';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Các lựa chọn và callback do form cung cấp ===
interface Props {id:string;label:string;value:string;options:readonly {value:string;label:string;preview?:ReactNode}[];disabled?:boolean;onChange:(value:string)=>void;}
export function OptionMenu({id,label,value,options,disabled=false,onChange}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Neo menu theo ô nhập, không ảnh hưởng bố cục form ===
 const menuId=useId(),menu=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false);
 const anchor=`--option-${menuId.replace(/[^a-zA-Z0-9-]/g,'')}`,selected=options.find(o=>o.value===value);
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Dùng lại phím mũi tên, Escape và cleanup ===
 useActionMenuKeyboard(menu,trigger,open);
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn một lần, đóng và trả focus về trường ===
 function choose(next:string){commitOptionMenu(menu.current,trigger.current);onChange(next);}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tên hiện tại và dấu check chung ngôn ngữ thiết kế ===
 return <><button id={id} type="button" ref={trigger} className="ui-input option-menu-trigger" disabled={disabled} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} popoverTarget={menuId} style={{anchorName:anchor} as CSSProperties}><span>{selected?.label??value}</span><Icon name="chevron" /></button>
  <div id={menuId} ref={menu} role="menu" aria-label={label} popover="auto" className="ui-action-menu option-menu" onBeforeToggle={e=>{if((e.nativeEvent as ToggleEvent).newState==='open')prepareOptionMenu(e.currentTarget);}} onToggle={e=>setOpen(e.currentTarget.matches(':popover-open'))} style={{positionAnchor:anchor} as CSSProperties}>{options.map(o=><button type="button" role="menuitemradio" aria-checked={value===o.value} key={o.value} className="ui-menu-item" onClick={()=>choose(o.value)}><span>{o.preview ?? o.label}</span>{value===o.value&&<Icon name="check" />}</button>)}</div>
 </>;
}
