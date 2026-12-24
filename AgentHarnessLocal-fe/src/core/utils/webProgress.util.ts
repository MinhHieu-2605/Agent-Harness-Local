import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type { AgentActivity, ChatPartial } from '../../config/chatApi.config';
import type { ChatMessage } from '../../config/chat.config';
import { CHAT_MARKDOWN_MAX_CHARACTERS } from '../../config/chatMarkdown.config';

const markdown = unified().use(remarkParse).use(remarkGfm);
export function webAddress(raw?: string) {
  if (!raw) return;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port) return url.href;
  } catch { /* Invalid addresses in old logs are not links. */ }
}

// Check rendered Markdown destinations. Text in code, a similar prefix or a title is not a citation.
export function citationLinks(content: string) {
  const links = new Set<string>();
  if (!content || content.length > CHAT_MARKDOWN_MAX_CHARACTERS) return links;
  const root = markdown.parse(content);
  const definitions = new Map<string, string>();
  const refs: string[] = [];
  const stack = [...root.children].reverse();
  while (stack.length) {
    const item = stack.pop()!;
    if (item.type === 'link' || item.type === 'definition') {
      const url = webAddress(item.url);
      if (url && item.type === 'link') links.add(url);
      if (url && item.type === 'definition' && !definitions.has(item.identifier)) definitions.set(item.identifier, url);
    } else if (item.type === 'linkReference') refs.push(item.identifier);
    else if ('children' in item) {
      for (let index = item.children.length - 1; index >= 0; index--) stack.push(item.children[index]);
    }
  }
  for (const id of refs) {
    const url = definitions.get(id);
    if (url) links.add(url);
  }
  return links;
}

export interface WebCardState {
  goal: string;
  steps: AgentActivity[];
}

// A web guide is evidence of planning only. A tool must succeed to mark its step done.
function webCatalog(activity: AgentActivity) {
  return activity.preview.name === 'read_tool_catalog' &&
    // Older chat logs store the catalog under tools/.
    (activity.preview.path === 'web/web-tool-index.md' || activity.preview.path === 'tools/web-tool-index.md') &&
    activity.status === 'succeeded';
}

export function continuingWebTask(messages: readonly ChatMessage[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== 'assistant' || !message.interrupted) break;
    if (message.activities?.some(a => webCatalog(a) ||
      a.preview.name === 'web_search' || a.preview.name === 'web_fetch')) return true;
  }
  return false;
}

// One visible card per question, even when Stop and Continue created several assistant messages.
export function webProgressByMessage(messages: readonly ChatMessage[], partial?: ChatPartial) {
  const cards = new Map<string, WebCardState>();
  let goal = '';
  let steps: AgentActivity[] = [];
  let lastId: string | undefined;
  function add(id: string, activities?: AgentActivity[]) {
    if (lastId) cards.delete(lastId);
    for (const activity of activities ?? []) {
      const { name, webSource } = activity.preview;
      if (webCatalog(activity) && !steps.length) {
        steps.push(activity);
        continue;
      }
      if (name === 'update_memory' && activity.status === 'succeeded') {
        // Show the selected candidate while leaving the model's raw search log intact.
        const search = steps.at(-1);
        if (search?.preview.name === 'web_search' && search.status === 'succeeded' &&
            search.requestId === activity.requestId && search.sessionId === activity.sessionId &&
            webSource && webAddress(webSource.url)) {
          steps[steps.length - 1] = { ...search, preview: { ...search.preview, webSource } };
        }
        continue;
      }
      if (name !== 'web_search' && name !== 'web_fetch') continue;
      // Older successful activities only have free-form output, so keep them in the tool log.
      if (activity.status === 'succeeded' && !webSource && activity.output !== 'No matching public sources found.') continue;
      steps.push(activity);
    }
    if (steps.length) cards.set(id, { goal, steps });
    lastId = id;
  }
  for (const message of messages) {
    if (message.role === 'user') {
      const text = message.content.trim();
      goal = text.length > 280 ? Array.from(text.slice(0, 560)).slice(0, 280).join('') + '…' : text;
    }
    if (message.role === 'assistant') add(message.id, message.activities);
    if (message.role === 'user' || !message.interrupted) {
      steps = [];
      lastId = undefined;
    }
  }
  if (partial) add(partial.requestId, partial.activities);
  return cards;
}
