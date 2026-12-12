// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Pure helpers không đọc DOM hoặc store ===
import type { UiMotion } from '../../config/appearance.config';
import type { MotionPhase } from '../../config/motion.config';
// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Chuyển động độc lập FPS và tôn trọng cấu hình OS ===
export function resolveMotion(value:UiMotion,systemReduced:boolean):UiMotion{return value==='off'?'off':systemReduced?'reduced':value;}
export function motionFrames(value:UiMotion,phase:MotionPhase,transform:string):Keyframe[]{
  if(value==='off')return[];
  const moved={opacity:0,transform:value==='full'?transform:'none'},rest={opacity:1,transform:'none'};
  return phase==='enter'?[moved,rest]:[rest,moved];
}

export function motionDuration(value:string){const match=/^(-?\d*\.?\d+)(ms|s)$/.exec(value.trim());return match?Math.max(0,Number(match[1])*(match[2]==='s'?1000:1)):0;}
