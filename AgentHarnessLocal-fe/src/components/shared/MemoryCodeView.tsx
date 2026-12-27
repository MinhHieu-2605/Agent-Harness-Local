import { useMemo, useSyncExternalStore, type CSSProperties } from 'react';
import { highlightCode } from '../../core/utils/highlightCode.util';
import type { MemoryJsonFormat } from '../../config/appearance.config';
import { getAppearance, subscribeAppearance } from '../../core/stores/appearance.store';
import { formatMemoryJson } from '../../core/utils/memoryJson.util';
import { CodeTokenNode } from './CodeTokenNode';

interface Props {
  source: string;
  kind: 'store' | 'execution';
  flow?: 'input' | 'output';
  format?: MemoryJsonFormat;
}

export function MemoryCodeView({ source, kind, flow, format }: Props) {
  const getFormat = () => format ?? (kind === 'store'
    ? getAppearance().preferences.memoryStoreJsonFormat
    : getAppearance().preferences.executionMemoryJsonFormat);
  const displayFormat = useSyncExternalStore(subscribeAppearance, getFormat, getFormat);
  const tokens = useMemo(() => highlightCode(
    displayFormat === 'pretty' ? formatMemoryJson(source) : source, 'json',
  ), [source, displayFormat]);
  const tokenScope = `--memory-auto-${kind}-${flow ?? 'base'}`;
  const readable = {
    '--memory-readable-key': `var(${tokenScope}-key)`,
    '--memory-readable-text': `var(${tokenScope}-text)`,
    '--memory-readable-string': `var(${tokenScope}-string)`,
    '--memory-readable-number': `var(${tokenScope}-number)`,
    '--memory-readable-literal': `var(${tokenScope}-literal)`,
  } as CSSProperties;
  return <pre style={readable} className="agent-activity-source agent-syntax memory-window-raw" data-memory-kind={kind} data-memory-flow={flow} tabIndex={0}>
    <code>{tokens.map((token, index) => <CodeTokenNode key={index} token={token} />)}</code>
  </pre>;
}
