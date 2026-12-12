// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Giới hạn preview và bản đồ cú pháp tĩnh ===
export const MAX_FILE_PREVIEW_BYTES = 1024 * 1024;
export const MAX_FILE_PREVIEW_LINES = 20000;
export const MAX_HIGHLIGHT_CHARACTERS = 100000;
export const CODE_LANGUAGES = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'typescript',
  json: 'json', jsonc: 'json', html: 'xml', htm: 'xml', xml: 'xml', svg: 'xml', vue: 'xml', svelte: 'xml', css: 'css', scss: 'scss',
  py: 'python', go: 'go', rs: 'rust', java: 'java', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cs: 'csharp', php: 'php', rb: 'ruby', swift: 'swift', kt: 'kotlin',
  sh: 'bash', bash: 'bash', zsh: 'bash', ps1: 'powershell', psm1: 'powershell', sql: 'sql', md: 'markdown', mdx: 'markdown', yml: 'yaml', yaml: 'yaml', toml: 'ini', ini: 'ini', log: 'plaintext',
} as const;

export const CODE_INDENT = '  ';

export const MAX_IMAGE_PREVIEW_BYTES = 10 * 1024 * 1024;
export const IMAGE_MIME_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp', svg: 'image/svg+xml' } as const;
