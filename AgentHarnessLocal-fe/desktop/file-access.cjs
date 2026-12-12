// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ tiến trình desktop đọc filesystem ===
const { open, realpath, stat, rename, unlink } = require('node:fs/promises');
const { constants } = require('node:fs');
const { randomUUID, createHash } = require('node:crypto');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const copyAttributes = promisify(execFile);

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Giới hạn preview độc lập ở biên native ===
const MAX_BYTES = 1024 * 1024;
const MAX_LINES = 20000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_MIME_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp', svg: 'image/svg+xml' };

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Kiểm tra biên đường dẫn và mã hóa ===
function preserveNewlines(original, draft) {
  const endings = original.match(/\r\n|\r|\n/g) ?? [];
  const oldLines = original.split(/\r\n|\r|\n/);
  const lines = draft.split(/\r\n|\r|\n/);
  const fallback = endings[0] ?? '\n';
  let prefix = 0, suffix = 0;
  while (prefix < oldLines.length && prefix < lines.length && oldLines[prefix] === lines[prefix]) prefix++;
  while (suffix < oldLines.length - prefix && suffix < lines.length - prefix && oldLines[oldLines.length - 1 - suffix] === lines[lines.length - 1 - suffix]) suffix++;
  return lines.map((line, index) => {
    if (index === lines.length - 1) return line;
    const oldIndex = lines.length === oldLines.length || index < prefix ? index : index >= lines.length - suffix ? oldLines.length - (lines.length - index) : -1;
    return line + (endings[oldIndex] ?? fallback);
  }).join('');
}
function within(root, file) { const relative = path.relative(root, file); return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative); }
function decode(buffer, info) {
  const encoding = buffer[0] === 255 && buffer[1] === 254 ? 'utf-16le' : buffer[0] === 254 && buffer[1] === 255 ? 'utf-16be' : 'utf-8';
  let content;
  try { content = new TextDecoder(encoding, { fatal: true }).decode(buffer); }
  catch { throw new Error('This file is not supported UTF-8 or UTF-16 text.'); }
  if (content.includes('\0')) throw new Error('Binary files cannot be shown as code.');
  if (content.split(/\r\n|\r|\n/).length > MAX_LINES) throw new Error('This file has too many lines to preview.');
  return { content, encoding, size: buffer.length, bom: encoding !== 'utf-8' || buffer.subarray(0,3).equals(Buffer.from([239,187,191])), version: createHash('sha256').update(buffer).update(`${info.dev}:${info.ino}`).digest('hex') };
}
function describeFileError(error) {
  if (error.code === 'ENOENT') return 'This file no longer exists. Choose it again.';
  if (error.code === 'EACCES' || error.code === 'EPERM') return 'Permission denied. Choose a file you can read.';
  if (error.code === 'ELOOP') return 'The file link changed. Choose the file again.';
  return error.message || 'Unable to read this file.';
}

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Capability chỉ được cấp sau lựa chọn của người dùng ===
function createFileAccess() {
  const workspaces = new Map();
  const files = new Map();
  const fileIds = new Map();
  const writes = new Map();

  // Gắn root thật với ID không thể suy ra từ đường dẫn renderer.
  async function grantWorkspace(directory) {
    const root = await realpath(directory);
    if (!(await stat(root)).isDirectory()) throw new Error('Choose a folder.');
    const id = randomUUID(); workspaces.set(id, root); return id;
  }
  // Chỉ cấp ID cho file được chọn qua hộp thoại OS, không nhận đường dẫn từ renderer.
  async function grantFile(filename) {
    const resolved = await realpath(filename);
    if (!(await stat(resolved)).isFile()) throw new Error('Choose a regular file.');
    let fileId = fileIds.get(resolved);
    if (!fileId) { fileId = randomUUID(); fileIds.set(resolved, fileId); files.set(fileId, resolved); }
    return { fileId, name: path.basename(resolved), path: resolved };
  }
  // Chuẩn hóa capability; không nhận đường dẫn tuyệt đối từ renderer.
  async function resolveRequest(request) {
    if (!request || typeof request !== 'object') throw new Error('Choose a file first.');
    let root = null;
    let resolved;
    if (typeof request.fileId === 'string' && !request.workspaceId) {
      resolved = files.get(request.fileId);
      if (!resolved) throw new Error('Choose this file again.');
    } else {
      root = workspaces.get(request.workspaceId);
      const relative = request.relativePath;
      if (!root || typeof relative !== 'string' || !relative || path.isAbsolute(relative) || path.win32.isAbsolute(relative) || relative.includes('\\') || relative.split('/').some((part) => part === '..')) throw new Error('The file is outside the selected folder.');
      resolved = await realpath(path.resolve(root, relative));
      if (!within(root, resolved)) throw new Error('The file is outside the selected folder.');
    }
    return { resolved, root };
  }
  // Đọc bị chặn ở root, file descriptor và kích thước; luôn đóng descriptor.
  async function read(request) {
    const { resolved, root } = await resolveRequest(request);
    const handle = await open(resolved, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
    try {
      // Linux fd xác nhận chính file đã mở, tránh đổi symlink giữa realpath và open.
      const actual = process.platform === 'linux' ? await realpath(`/proc/self/fd/${handle.fd}`) : await realpath(resolved);
      if (root ? !within(root, actual) : actual !== resolved) throw new Error('The file is outside the selected location.');
      const info = await handle.stat();
      const extension = path.extname(resolved).slice(1).toLowerCase();
      const mime = Object.hasOwn(IMAGE_MIME_TYPES, extension) ? IMAGE_MIME_TYPES[extension] : null;
      const limit = mime && mime !== 'image/svg+xml' ? MAX_IMAGE_BYTES : MAX_BYTES;
      if (!info.isFile()) throw new Error('Only regular text files can be previewed.');
      if (info.size > limit) throw new Error(`This file is too large to preview (maximum ${limit / 1024 / 1024} MB).`);
      const buffer = Buffer.alloc(limit + 1);
      let length = 0;
      while (length < buffer.length) {
        const result = await handle.read(buffer, length, buffer.length - length, length);
        if (!result.bytesRead) break;
        length += result.bytesRead;
      }
      if (length > limit) throw new Error(`This file is too large to preview (maximum ${limit / 1024 / 1024} MB).`);
      const bytes = buffer.subarray(0, length);
      const image = mime ? { mime, dataUrl: `data:${mime};base64,${bytes.toString('base64')}` } : undefined;
      if (image && mime !== 'image/svg+xml') return { content: '', encoding: '', size: length, image, version: createHash('sha256').update(bytes).update(`${info.dev}:${info.ino}`).digest('hex') };
      return { ...decode(bytes, info), ...(image ? { image } : {}) };
    } finally { await handle.close(); }
  }
  // Save xếp hàng theo đường dẫn thật, kiểm tra phiên bản và thay file nguyên tử trên Linux.
  async function write(request) {
    if (process.platform !== 'linux') throw new Error('Saving is currently supported in the Linux app.');
    if (typeof request?.content !== 'string' || request.content.includes('\0') || typeof request.expectedVersion !== 'string') throw new Error('Reload this file before saving.');
    if (request.content.length > MAX_BYTES) throw new Error('This file is too large to save (maximum 1 MB).');
    const location = await resolveRequest(request);
    const previous = writes.get(location.resolved) ?? Promise.resolve();
    const pending = previous.catch(() => {}).then(() => writeGranted(location, request));
    writes.set(location.resolved, pending);
    try { return await pending; }
    finally { if (writes.get(location.resolved) === pending) writes.delete(location.resolved); }
  }
  // Temp file cùng thư mục, qua fd đã xác thực; không truncate bản gốc khi lỗi.
  async function writeGranted({ resolved, root }, request) {
    const handle = await open(resolved, constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    let directory;
    let tempPath;
    try {
      const actual = await realpath(`/proc/self/fd/${handle.fd}`);
      if (actual !== resolved || (root && !within(root, actual))) throw new Error('The file is outside the selected location.');
      const info = await handle.stat();
      if (!info.isFile() || !(info.mode & 0o222)) throw new Error('This file is not writable.');
      if (info.nlink > 1) throw new Error('Saving hard-linked files is not supported; the original links have been kept.');
      const original = await read({ fileId: registerResolved(resolved) });
      if (original.image && original.image.mime !== 'image/svg+xml') throw new Error('Raster images cannot be edited as text.');
      if (original.version !== request.expectedVersion) throw new Error('File changed on disk. Reload before saving.');
      const content = preserveNewlines(original.content, request.content);
      if (content.split(/\r\n|\r|\n/).length > MAX_LINES) throw new Error('This file has too many lines to save.');
      let bytes;
      if (original.encoding === 'utf-16le' || original.encoding === 'utf-16be') {
        const encoded = Buffer.from(content, 'utf16le');
        if (original.encoding === 'utf-16be') encoded.swap16();
        bytes = Buffer.concat([Buffer.from(original.encoding === 'utf-16le' ? [255,254] : [254,255]), encoded]);
      } else bytes = Buffer.concat([original.bom ? Buffer.from([239,187,191]) : Buffer.alloc(0), Buffer.from(content, 'utf8')]);
      if (bytes.length > MAX_BYTES) throw new Error('This file is too large to save (maximum 1 MB).');
      directory = await open(path.dirname(resolved), constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      const parent = await realpath(`/proc/self/fd/${directory.fd}`);
      if (parent !== path.dirname(resolved) || (root && parent !== root && !within(root, parent))) throw new Error('The file is outside the selected location.');
      const anchored = `/proc/self/fd/${directory.fd}`;
      tempPath = `${anchored}/.agent-harness-${randomUUID()}.tmp`;
      const temp = await open(tempPath, 'wx', 0o600);
      let saved;
      try { await temp.writeFile(bytes);
        // GNU coreutils giữ cả ACL, xattr và owner/group trên inode thay thế.
        await copyAttributes('/usr/bin/cp', ['--attributes-only', '--preserve=mode,ownership,xattr', '--', `/proc/${process.pid}/fd/${handle.fd}`, `/proc/${process.pid}/fd/${temp.fd}`]);
        await temp.sync(); saved = decode(bytes, await temp.stat()); }
      finally { await temp.close(); }
      // Kiểm tra lại ngay trước commit để không ghi đè thay đổi hoặc link vừa bị thay.
      const current = await read({ fileId: registerResolved(resolved) });
      if (current.version !== request.expectedVersion || (await realpath(resolved)) !== resolved) throw new Error('File changed on disk. Reload before saving.');
      await rename(tempPath, `${anchored}/${path.basename(resolved)}`);
      tempPath = null;
      return saved;
    } finally {
      if (tempPath) await unlink(tempPath).catch(() => {});
      if (directory) await directory.close();
      await handle.close();
    }
  }
  // ID nội bộ dùng lại bộ đọc đã có kiểm tra fd; không trả thêm capability ra renderer.
  function registerResolved(resolved) {
    let id = fileIds.get(resolved);
    if (!id) { id = randomUUID(); fileIds.set(resolved, id); files.set(id, resolved); }
    return id;
  }
  return { grantWorkspace, grantFile, read, write };
}
module.exports = { createFileAccess, describeFileError };
