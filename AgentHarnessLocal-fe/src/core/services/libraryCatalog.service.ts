// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Đọc bản tài liệu đi cùng bản build Frontend ===
import { LIBRARY_SKILL_TITLES } from '../../config/library.config';

const skillFiles = import.meta.glob('../../../AgentHarnessLocal-library/skills/layer-2/*/*/SKILL.md', {
  eager: true, query: '?raw', import: 'default',
}) as Record<string, string>;
const resourceFiles = import.meta.glob('../../../AgentHarnessLocal-library/skills/layer-{3,4}/*/*/*.md', {
  eager: true, query: '?raw', import: 'default',
}) as Record<string, string>;

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chuẩn bị Markdown đọc liền từ các tầng của skill ===
const sectionHeadings: Readonly<Record<string, string>> = {
  scope: '## Phạm vi',
  core_rules: '## Quy tắc cốt lõi',
  references: '## Tài liệu tham khảo',
};

function renderableMarkdown(content: string) {
  let fence = '';
  return content.split('\n').map(line => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (marker) {
      const [, delimiter, suffix] = marker;
      if (!fence) fence = delimiter;
      else if (delimiter[0] === fence[0] && delimiter.length >= fence.length && !suffix.trim()) fence = '';
      return line;
    }
    if (fence) return line;
    const tag = line.match(/^\s*<(\/?)(scope|core_rules|references|index|details|example)(?:\s+[^>]*)?>\s*$/);
    return tag ? (tag[1] ? '' : sectionHeadings[tag[2]] ?? '') : line;
  }).join('\n').trim();
}

function getResources(layer: number, id: string) {
  const folder = `/layer-${layer}/${id}/`;
  return Object.entries(resourceFiles)
    .filter(([path]) => path.includes(folder))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, content]) => renderableMarkdown(content));
}

export const librarySkills = Object.entries(skillFiles).map(([path, content]) => {
  const [, id = ''] = path.match(/\/layer-2\/(.+)\/SKILL\.md$/) ?? [];
  const [group, name] = id.split('/');
  const frontmatter = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  const description = frontmatter?.[1].match(/^description: (.+)$/m)?.[1].trim() ?? '';
  const rules = renderableMarkdown(content.slice(frontmatter?.[0].length ?? 0));
  return {
    id, group, name, description,
    title: LIBRARY_SKILL_TITLES[id] ?? name,
    markdown: [rules, ...getResources(3, id), ...getResources(4, id)].filter(Boolean).join('\n\n---\n\n'),
  };
});
