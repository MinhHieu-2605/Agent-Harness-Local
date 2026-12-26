import {useMemo} from 'react';
import {highlightCode} from '../../core/utils/highlightCode.util';
import {CodeTokenNode} from './CodeTokenNode';

export function XmlCodeView({source}: {source: string}) {
  const tokens = useMemo(() => highlightCode(source, 'xml'), [source]);

  return <pre className="agent-activity-source agent-syntax agent-xml-source" tabIndex={0}>
    <code>{tokens.map((token, index) => <CodeTokenNode key={index} token={token} />)}</code>
  </pre>;
}
