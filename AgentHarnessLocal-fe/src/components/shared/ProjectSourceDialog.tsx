import { useEffect, useId, useState } from 'react';
import type { CodeFileSource } from '../../config/folder.config';
import { readProjectSource } from '../../api/filePreview.api';
import { loadingCodeFile } from '../../core/utils/projectSource.util';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { CodeDocument } from './CodeWindow';

export function ProjectSourceDialog({ source, onClose }: { source: CodeFileSource; onClose: () => void }) {
  const [file, setFile] = useState(() => loadingCodeFile(source, 1));
  const t = useTranslation();
  const titleId = useId();
  const dialogRef = useModalDialog();

  useEffect(() => {
    let active = true;
    void readProjectSource(source).then(result => {
      if (active) setFile(current => ({ ...current, ...result, status: 'ready' }));
    }).catch(error => {
      if (active) setFile(current => ({ ...current, status: 'error', error: error instanceof Error ? error.message : 'Could not open project source.' }));
    });
    return () => { active = false; };
  }, [source]);

  return <dialog ref={dialogRef} className="ui-dialog project-source-dialog" aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="project-source-dialog-content">
      <header className="ui-dialog-heading">
        <h2 id={titleId}>{source.path}:{source.citation?.line}</h2>
        <button className="ui-button" type="button" onClick={onClose} data-dialog-initial-focus>{t('Close')}</button>
      </header>
      <CodeDocument file={file} active mode="view" readOnly />
    </div>
  </dialog>;
}
