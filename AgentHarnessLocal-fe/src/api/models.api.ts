// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Lưu cấu hình tại máy qua bridge Rust đang có ===
import {MODEL_STORAGE_KEY} from '../config/models.config';
import type {ModelCatalog,PreviewModelReply,TestConnection,TestModel,TestModelPreflight} from '../config/models.config';
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Native là nguồn chính; trình duyệt dùng bộ nhớ riêng cùng origin ===
// Đọc cấu hình, không gọi đến server mô hình khi mở Settings.
export async function loadModelCatalog():Promise<unknown>{
 if(window.desktop?.storageBootstrap)return (await window.desktop.storageBootstrap()).settings.modelCatalog;
 return JSON.parse(localStorage.getItem(MODEL_STORAGE_KEY)||'null');
}
// Chỉ ghi trường modelCatalog, giữ nguyên theme, cây thư mục và phiên chat.
export async function saveModelCatalog(catalog:ModelCatalog):Promise<void>{
 if(window.desktop?.saveState){await window.desktop.saveState({settings:{modelCatalog:catalog}});return;}
 localStorage.setItem(MODEL_STORAGE_KEY,JSON.stringify(catalog));
}

// Chỉ chuyển yêu cầu kiểm tra do người dùng khởi tạo sang Rust; không gọi server từ renderer.
export const testConnection:TestConnection=async connection=>{
 if(!window.desktop?.testModelConnection)throw {code:'native_only'};
 return window.desktop.testModelConnection(connection);
};
export const testModel:TestModel=async request=>{
 if(!window.desktop?.testModel)throw {code:'native_only'};
 return window.desktop.testModel(request);
};
export const previewModelReply: PreviewModelReply = async (modelId, prompt) => {
 if (!window.desktop?.previewModelReply) throw {code: 'native_only'};
 return window.desktop.previewModelReply(modelId, prompt);
};
export const testModelPreflight:TestModelPreflight=async modelId=>{
 if(!window.desktop?.testModelPreflight)throw {code:'native_only'};
 return window.desktop.testModelPreflight(modelId);
};
