// === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Clipboard chỉ chạy khi người dùng chọn Copy ===
export async function copyText(text: string) {
  if (!navigator.clipboard) throw new Error('Clipboard is unavailable.');
  await navigator.clipboard.writeText(text);
}
