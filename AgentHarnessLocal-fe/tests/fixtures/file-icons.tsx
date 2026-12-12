// Test-only file tree; not imported into production.
import { createRoot } from 'react-dom/client';
import { FolderWindow } from '../../src/components/shared/FolderWindow';
import '../../src/styles/global.css';
const names = ['App.tsx','main.ts','script.py','styles.css','package.json','start-servers.ps1','backend.error.log','192605','192605.pub'];
const root = { kind: 'directory' as const, name: 'Project', path: 'Project', children: names.map(name => ({ kind: 'file' as const, name, path: `Project/${name}` })) };
const noop = () => {};
createRoot(document.getElementById('root')!).render(<div style={{ width: 320, height: '100dvh' }}><FolderWindow root={root} selectedPath={null} isOpen error={null} onSelectPath={noop} onOpenFolder={noop} onError={noop} onClose={noop} /></div>);
