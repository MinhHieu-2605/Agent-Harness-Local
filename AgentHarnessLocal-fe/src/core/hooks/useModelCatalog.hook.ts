// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cùng snapshot cho Models và các phiên chat ===
import {useEffect,useSyncExternalStore} from 'react';
import {getModelCatalog,startModelCatalog,subscribeModelCatalog,updateModelCatalog} from '../stores/models.store';
export function useModelCatalog(){
 // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Không giữ bản sao danh sách riêng ở mỗi cửa sổ ===
 const state=useSyncExternalStore(subscribeModelCatalog,getModelCatalog,getModelCatalog);
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Đăng ký đồng bộ kèm cleanup khi không còn người dùng ===
 useEffect(startModelCatalog,[]);
 return {...state,updateModelCatalog};
}
