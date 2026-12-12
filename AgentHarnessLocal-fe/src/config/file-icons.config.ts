// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Tên đặc biệt ưu tiên trước phần mở rộng ===
export const FILE_ICONS_BY_NAME = {
  'package.json': 'file-npm', 'package-lock.json': 'file-npm', 'npm-shrinkwrap.json': 'file-npm',
  'tsconfig.json': 'file-typescript', 'jsconfig.json': 'file-javascript',
  'dockerfile': 'file-docker', 'docker-compose.yml': 'file-docker', 'docker-compose.yaml': 'file-docker', 'compose.yml': 'file-docker', 'compose.yaml': 'file-docker',
  '.gitignore': 'file-git', '.gitattributes': 'file-git', '.gitmodules': 'file-git',
  'go.mod': 'file-go', 'go.sum': 'file-go', 'cargo.toml': 'file-rust', 'cargo.lock': 'file-rust',
  'requirements.txt': 'file-python', 'pyproject.toml': 'file-python', 'pipfile': 'file-python',
} as const;
export const FILE_ICONS_BY_EXTENSION = {
  tsx: 'file-react', jsx: 'file-react', ts: 'file-typescript', mts: 'file-typescript', cts: 'file-typescript',
  js: 'file-javascript', mjs: 'file-javascript', cjs: 'file-javascript',
  py: 'file-python', pyw: 'file-python', go: 'file-go', rs: 'file-rust',
  html: 'file-html', htm: 'file-html', css: 'file-css', scss: 'file-sass', sass: 'file-sass',
  vue: 'file-vue', svelte: 'file-svelte', json: 'file-json', jsonc: 'file-json', json5: 'file-json',
  md: 'file-markdown', mdx: 'file-markdown', markdown: 'file-markdown',
  c: 'file-c', h: 'file-c', cpp: 'file-cpp', cc: 'file-cpp', cxx: 'file-cpp', hpp: 'file-cpp',
  cs: 'file-dotnet', fs: 'file-dotnet', csproj: 'file-dotnet', sln: 'file-dotnet',
  java: 'file-java', jar: 'file-java', php: 'file-php', rb: 'file-ruby', swift: 'file-swift', kt: 'file-kotlin', kts: 'file-kotlin', dart: 'file-dart', lua: 'file-lua',
  ps1: 'file-powershell', psm1: 'file-powershell', psd1: 'file-powershell', sh: 'file-shell', bash: 'file-shell', zsh: 'file-shell', fish: 'file-shell',
  sql: 'file-database', sqlite: 'file-database', db: 'file-database',
  png: 'file-image', jpg: 'file-image', jpeg: 'file-image', gif: 'file-image', svg: 'file-image', webp: 'file-image', ico: 'file-image', avif: 'file-image',
  zip: 'file-archive', gz: 'file-archive', tar: 'file-archive', tgz: 'file-archive', '7z': 'file-archive',
  log: 'file-log', pub: 'file-key', pem: 'file-key', key: 'file-key',
  yaml: 'file-config', yml: 'file-config', toml: 'file-config', ini: 'file-config', conf: 'file-config', config: 'file-config', env: 'file-config',
} as const;
