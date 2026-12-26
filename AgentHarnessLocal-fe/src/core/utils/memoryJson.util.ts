import { MAX_HIGHLIGHT_CHARACTERS } from '../../config/file-preview.config';

const JSON_TOKENS = /"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s"{}\[\],:]+/g;

// Keep the original tokens, including large numbers and duplicate keys.
export function formatMemoryJson(source: string): string {
  if (source.length > MAX_HIGHLIGHT_CHARACTERS) return source;
  try {
    JSON.parse(source);
  } catch {
    return source;
  }

  const tokens = source.match(JSON_TOKENS) ?? [];
  let depth = 0;
  let formatted = '';
  const indentation = () => '\n' + '  '.repeat(depth);
  for (const [index, token] of tokens.entries()) {
    if (token === '{' || token === '[') {
      formatted += token;
      depth++;
      if (tokens[index + 1] !== (token === '{' ? '}' : ']')) formatted += indentation();
    } else if (token === '}' || token === ']') {
      depth--;
      if (tokens[index - 1] !== (token === '}' ? '{' : '[')) formatted += indentation();
      formatted += token;
    } else if (token === ',') {
      formatted += ',' + indentation();
    } else {
      formatted += token === ':' ? ': ' : token;
    }
    if (formatted.length > MAX_HIGHLIGHT_CHARACTERS) return source;
  }
  return formatted;
}
