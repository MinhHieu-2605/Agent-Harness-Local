import {useMemo} from 'react';
import {MAX_HIGHLIGHT_CHARACTERS} from '../../config/file-preview.config';
import type {CodeToken} from '../../config/folder.config';
import {highlightCode} from '../../core/utils/highlightCode.util';
import {CodeTokenNode} from './CodeTokenNode';

export function isXmlSource(source: string) {
  return /^\s*(?:```xml[^\S\r\n]*\r?\n\s*)?<(?:[a-z_][\w.:-]*(?=[\s/>])|\?xml\b|!--)/i.test(source);
}

function highlightXmlInJson(source: string): CodeToken[] {
  if (source.length > MAX_HIGHLIGHT_CHARACTERS) return [{type:'text', value:source}];

  const tokens: CodeToken[] = [];
  let cursor = 0;
  // Locate JSON string values and highlight only their XML tag names with the shared theme.
  // All tokens are sliced from the original log so JSON escapes and whitespace survive copying.
  for (const field of source.matchAll(/"content"\s*:\s*("(?:[^"\\]|\\.)*")/g)) {
    const literal = field[1];
    let decoded: unknown;
    try { decoded = JSON.parse(literal); }
    catch { continue; }
    if (typeof decoded !== 'string' || !isXmlSource(decoded)) continue;
    const offset = field.index + field[0].length - literal.length;
    for (const tag of literal.matchAll(/<\/?([a-z_][\w.:-]*)(?=[\s/>]|\\[nrt])/gi)) {
      const name = tag[1];
      const start = offset + tag.index + tag[0].length - name.length;
      tokens.push({type:'text', value:source.slice(cursor, start)}, {
        type:'element', className:'hljs-tag',
        children:[{type:'element', className:'hljs-name', children:[{type:'text', value:name}]}],
      });
      cursor = start + name.length;
    }
  }
  tokens.push({type:'text', value:source.slice(cursor)});
  return tokens;
}

export function XmlCodeView({source, embeddedInJson = false}: {source: string; embeddedInJson?: boolean}) {
  const tokens = useMemo(() => embeddedInJson ? highlightXmlInJson(source) : highlightCode(source, 'xml'), [source, embeddedInJson]);

  return <pre className="agent-activity-source agent-syntax agent-xml-source" tabIndex={0}>
    <code>{tokens.map((token, index) => <CodeTokenNode key={index} token={token} />)}</code>
  </pre>;
}
