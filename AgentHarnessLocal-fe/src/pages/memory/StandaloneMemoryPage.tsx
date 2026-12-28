import {useEffect, useState} from 'react';
import {getMemoryWindow, onMemoryWindowUpdated} from '../../api/memoryWindow.api';
import {MemoryWindow} from '../../components/shared/MemoryWindow';
import {WindowControls} from '../../components/shared/WindowControls';
import {TooltipLayer} from '../../components/ui/TooltipLayer';
import {useDesktopWindowControls} from '../../effects/useDesktopWindowControls.effect';
import {useTranslation} from '../../effects/useTranslation.effect';
import type {MemoryWindowData} from '../../core/utils/memoryWindow.util';

export function StandaloneMemoryPage() {
  const [data, setData] = useState<MemoryWindowData>();
  const [error, setError] = useState('');
  const controls = useDesktopWindowControls('memory-window');
  const t = useTranslation();
  useEffect(() => {
    let active = true;
    let received = false;
    const listener = onMemoryWindowUpdated(snapshot => {
      received = true;
      if (active) {
        setData(snapshot);
        setError('');
      }
    });
    void listener.then(getMemoryWindow).then(snapshot => {
      if (active && !received && snapshot) setData(snapshot);
    }).catch(() => {
      if (active) setError('Could not load the memory window.');
    });
    return () => {active = false; void listener.then(unlisten => unlisten()).catch(() => {});};
  }, []);
  return <div className="standalone-memory-root">
    <header className="topbar standalone-memory-titlebar">
      <span>{t('Memory')} — Apex Local</span>
      {controls.available && <WindowControls {...controls} />}
    </header>
    {controls.error && <p className="folder-window-error" role="alert">{t(controls.error)}</p>}
    <MemoryWindow key={data?.kind} detached data={data} error={error} />
    {!controls.isMaximized && <div className="memory-native-resize-handle" aria-hidden="true" />}
    <TooltipLayer />
  </div>;
}
