// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Icon TSX riêng, màu theo currentColor ===
import type {SVGProps} from 'react';
// === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Cùng viewBox và thông số nét với registry chung ===
export function EyeIcon(props:SVGProps<SVGSVGElement>){return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>;}
