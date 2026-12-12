// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Các bề mặt UI dùng chung một cấu hình ===
export type MotionKind='left'|'right'|'bottom'|'dialog'|'page';
export type MotionPhase='enter'|'exit';
export const MOTION_OVERLAY_SELECTOR='.ui-action-menu';
export const MOTION_X_DIRECTIONS={left:-1,right:1} as const;

export const MOTION_EXIT_SAFETY_MS=1000;
