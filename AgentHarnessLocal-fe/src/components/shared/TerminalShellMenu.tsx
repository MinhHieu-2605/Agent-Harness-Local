// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Danh sách shell do native nhận diện ===
import { useId,useRef,useState } from 'react';
import type { CSSProperties,SyntheticEvent } from 'react';
import type { TerminalShell,TerminalShellOption } from '../../config/terminal.config';
import { useActionMenuKeyboard } from '../../effects/useActionMenuKeyboard.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Shell chưa cài được hiển thị rõ, không giả lập ===
interface TerminalShellMenuProps {shells:TerminalShellOption[];disabled:boolean;onCreate:(shell:TerminalShell)=>void;onRefresh:()=>void;}
export function TerminalShellMenu({shells,disabled,onCreate,onRefresh}:TerminalShellMenuProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Dùng popover và điều hướng bàn phím chung ===
  const t=useTranslation(),id=useId(),menu=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false);
  const anchor=`--terminal-shell-${id.replace(/[^a-zA-Z0-9-]/g,'')}`;
  useActionMenuKeyboard(menu,trigger,open);
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn profile tạo phiên riêng ===
  function choose(shell:TerminalShell){menu.current?.hidePopover();onCreate(shell);}
  function toggle(event:SyntheticEvent<HTMLDivElement>){const visible=event.currentTarget.matches(':popover-open');setOpen(visible);if(visible)onRefresh();}
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Bash và PowerShell cùng menu cạnh nút cộng ===
  return <><button ref={trigger} className="ui-icon-button terminal-shell-trigger" type="button" disabled={disabled} popoverTarget={id} aria-label={t('Select shell')} data-tooltip={t('Select shell')} aria-expanded={open} aria-haspopup="menu" style={{anchorName:anchor} as CSSProperties}><Icon name="chevron" /></button>
    <div ref={menu} id={id} popover="auto" role="menu" className="ui-action-menu terminal-shell-menu" onToggle={toggle} style={{positionAnchor:anchor} as CSSProperties}>{shells.map(shell=><button key={shell.id} type="button" role="menuitem" className="ui-menu-item" data-shell={shell.id} disabled={!shell.available} onClick={()=>choose(shell.id)}><Icon name="terminal" /><span>{shell.label}</span>{!shell.available&&<span className="terminal-shell-unavailable">{t('Not installed')}</span>}</button>)}</div></>;
}
