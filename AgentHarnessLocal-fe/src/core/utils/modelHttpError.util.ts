// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dùng chung cấu hình với API mô hình ===
import errors from '../../config/modelHttpErrors.config.json';

const statuses: Readonly<Record<number, {code:string; message:string; retry:boolean}>> = errors;

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Chỉ dùng mã HTTP thực nhận ===
export function modelHttpStatus(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599 ? value : undefined;
}

export function diagnosticCode(status: unknown, code: string) {
  const n = modelHttpStatus(status);
  if (!n) return code;
  const label = code && code !== 'http' ? code : statuses[n]?.code ?? code;
  return label ? `HTTP ${n} · ${label}` : `HTTP ${n}`;
}

export function modelHttpError(error: unknown, fallback: string) {
  if (!error || typeof error !== 'object' || !('status' in error)) return fallback;
  const n = modelHttpStatus(error.status);
  if (!n || n < 400) return fallback;
  if (n === 400 && 'code' in error && ['thinking','thinking_parameter','token_parameter'].includes(String(error.code))) return fallback;
  return statuses[n]?.message ?? `HTTP ${n}`;
}
