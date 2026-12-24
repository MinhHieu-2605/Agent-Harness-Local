// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Lỗi UI có thông điệp cố định, không phản chiếu body/key từ server ===
import { modelHttpError } from './modelHttpError.util';
import {CHAT_API_ERRORS,CHAT_API_FALLBACK_ERROR, type ModelStep} from '../../config/chatApi.config';
// A reminder can arrive before the first response token, or be the entire step on Stop.
export function hasModelStepLog(step: ModelStep) {
  return Boolean(step.thinking || step.webReminder || step.colabTrace);
}
export function chatApiErrorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : '';
}
export function chatApiError(error: unknown) {
  const code = chatApiErrorCode(error);
  return modelHttpError(error, Object.hasOwn(CHAT_API_ERRORS, code) ? CHAT_API_ERRORS[code] : CHAT_API_FALLBACK_ERROR);
}
