// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ chính nhận điều hướng do người dùng yêu cầu từ chat riêng ===
import {useEffect} from 'react';
import {COLAB_RECONNECT_ROUTE,MODELS_SETTINGS_ROUTE} from '../config/settings.config';
// === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Listener chỉ thuộc layout và luôn có cleanup ===
export function useModelSettingsNavigation(navigate:(path:string)=>void){
 useEffect(()=>window.desktop?.onOpenModelSettings?.(focusColab=>navigate(focusColab?COLAB_RECONNECT_ROUTE:MODELS_SETTINGS_ROUTE)),[navigate]);
}
