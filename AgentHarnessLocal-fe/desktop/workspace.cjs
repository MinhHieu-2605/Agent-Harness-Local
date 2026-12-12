// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Filesystem chỉ chạy trong tiến trình desktop ===
const { readdir } = require('node:fs/promises');
const path = require('node:path');

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Đọc cấu trúc thư mục, không đọc nội dung file ===
// Chỉ duyệt thư mục đã được chọn trong hộp thoại hệ điều hành.
async function readDirectorySelection(directoryPath) {
  const entries = [];
  await collectEntries(directoryPath, '', entries);
  return { name: path.basename(directoryPath) || path.parse(directoryPath).root, entries };
}

// Giữ thư mục rỗng và file ẩn; symlink không được duyệt để tránh vòng lặp.
async function collectEntries(directoryPath, prefix, entries) {
  const children = await readdir(directoryPath, { withFileTypes: true });
  for (const child of children) {
    const relativePath = prefix ? `${prefix}/${child.name}` : child.name;
    const kind = child.isDirectory() ? 'directory' : 'file';
    const entry = { relativePath, kind };
    entries.push(entry);
    if (kind === 'directory') {
      try {
        await collectEntries(path.join(directoryPath, child.name), relativePath, entries);
      } catch (error) {
        if (error.code === 'EACCES' || error.code === 'EPERM') entry.unreadable = true;
        else throw error;
      }
    }
  }
}

module.exports = { readDirectorySelection };
