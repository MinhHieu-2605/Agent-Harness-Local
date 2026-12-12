// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Component icon tệp theo ngôn ngữ/định dạng ===
import { ReactFileIcon } from './ReactFileIcon';
import { TypescriptFileIcon } from './TypescriptFileIcon';
import { JavascriptFileIcon } from './JavascriptFileIcon';
import { PythonFileIcon } from './PythonFileIcon';
import { GoFileIcon } from './GoFileIcon';
import { RustFileIcon } from './RustFileIcon';
import { HtmlFileIcon } from './HtmlFileIcon';
import { CssFileIcon } from './CssFileIcon';
import { SassFileIcon } from './SassFileIcon';
import { VueFileIcon } from './VueFileIcon';
import { SvelteFileIcon } from './SvelteFileIcon';
import { JsonFileIcon } from './JsonFileIcon';
import { MarkdownFileIcon } from './MarkdownFileIcon';
import { DockerFileIcon } from './DockerFileIcon';
import { GitFileIcon } from './GitFileIcon';
import { NpmFileIcon } from './NpmFileIcon';
import { ShellFileIcon } from './ShellFileIcon';
import { CFileIcon } from './CFileIcon';
import { CppFileIcon } from './CppFileIcon';
import { DotnetFileIcon } from './DotnetFileIcon';
import { JavaFileIcon } from './JavaFileIcon';
import { PhpFileIcon } from './PhpFileIcon';
import { RubyFileIcon } from './RubyFileIcon';
import { SwiftFileIcon } from './SwiftFileIcon';
import { KotlinFileIcon } from './KotlinFileIcon';
import { DartFileIcon } from './DartFileIcon';
import { LuaFileIcon } from './LuaFileIcon';
import { PowershellFileIcon } from './PowershellFileIcon';
import { DatabaseFileIcon } from './DatabaseFileIcon';
import { ImageFileIcon } from './ImageFileIcon';
import { ArchiveFileIcon } from './ArchiveFileIcon';
import { LogFileIcon } from './LogFileIcon';
import { KeyFileIcon } from './KeyFileIcon';
import { ConfigFileIcon } from './ConfigFileIcon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: ID ổn định, không phụ thuộc tên file của người dùng ===
export const FILE_TYPE_ICONS = {
  'file-react': { id: 'file-react', component: ReactFileIcon },
  'file-typescript': { id: 'file-typescript', component: TypescriptFileIcon },
  'file-javascript': { id: 'file-javascript', component: JavascriptFileIcon },
  'file-python': { id: 'file-python', component: PythonFileIcon },
  'file-go': { id: 'file-go', component: GoFileIcon },
  'file-rust': { id: 'file-rust', component: RustFileIcon },
  'file-html': { id: 'file-html', component: HtmlFileIcon },
  'file-css': { id: 'file-css', component: CssFileIcon },
  'file-sass': { id: 'file-sass', component: SassFileIcon },
  'file-vue': { id: 'file-vue', component: VueFileIcon },
  'file-svelte': { id: 'file-svelte', component: SvelteFileIcon },
  'file-json': { id: 'file-json', component: JsonFileIcon },
  'file-markdown': { id: 'file-markdown', component: MarkdownFileIcon },
  'file-docker': { id: 'file-docker', component: DockerFileIcon },
  'file-git': { id: 'file-git', component: GitFileIcon },
  'file-npm': { id: 'file-npm', component: NpmFileIcon },
  'file-shell': { id: 'file-shell', component: ShellFileIcon },
  'file-c': { id: 'file-c', component: CFileIcon },
  'file-cpp': { id: 'file-cpp', component: CppFileIcon },
  'file-dotnet': { id: 'file-dotnet', component: DotnetFileIcon },
  'file-java': { id: 'file-java', component: JavaFileIcon },
  'file-php': { id: 'file-php', component: PhpFileIcon },
  'file-ruby': { id: 'file-ruby', component: RubyFileIcon },
  'file-swift': { id: 'file-swift', component: SwiftFileIcon },
  'file-kotlin': { id: 'file-kotlin', component: KotlinFileIcon },
  'file-dart': { id: 'file-dart', component: DartFileIcon },
  'file-lua': { id: 'file-lua', component: LuaFileIcon },
  'file-powershell': { id: 'file-powershell', component: PowershellFileIcon },
  'file-database': { id: 'file-database', component: DatabaseFileIcon },
  'file-image': { id: 'file-image', component: ImageFileIcon },
  'file-archive': { id: 'file-archive', component: ArchiveFileIcon },
  'file-log': { id: 'file-log', component: LogFileIcon },
  'file-key': { id: 'file-key', component: KeyFileIcon },
  'file-config': { id: 'file-config', component: ConfigFileIcon },
} as const;
