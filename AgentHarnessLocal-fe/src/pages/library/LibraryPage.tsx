// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Router, tài liệu kỹ năng và thành phần giao diện ===
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LIBRARY_GROUPS, LIBRARY_SKILL_ICONS } from '../../config/library.config';
import { librarySkills } from '../../core/services/libraryCatalog.service';
import { useTranslation } from '../../effects/useTranslation.effect';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Icon } from '../../components/ui/Icon';
import '../../styles/library.css';

export function LibraryPage() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Đồng bộ nhóm và skill với thanh bên ===
  const [params, setParams] = useSearchParams();
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ từ khóa khi mở và quay lại danh sách ===
  const [query, setQuery] = useState('');
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lọc skill theo nhóm và từ khóa ===
  const group = LIBRARY_GROUPS.find(item => item.id === params.get('group')) ?? LIBRARY_GROUPS[0];
  const skill = librarySkills.find(item => item.id === params.get('skill'));
  const keyword = query.trim().toLocaleLowerCase();
  const matches = librarySkills.filter(item => (group.id === 'all' || item.group === group.id)
    && `${t(item.title)} ${item.name} ${item.description}`.toLocaleLowerCase().includes(keyword));

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Mở skill và trở về nhóm đang duyệt ===
  function handleSelectSkill(id: string) {
    const next = new URLSearchParams(params);
    if (id) next.set('skill', id);
    else next.delete('skill');
    setParams(next);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Duyệt thẻ hoặc đọc nội dung skill dưới dạng Markdown ===
  return (
    <section className="library-page" aria-labelledby="library-title">
      <header className="library-heading">
        {skill ? (
          <button className="ui-icon-button library-back" type="button"
            aria-label={t('Back to skills')} data-tooltip={t('Back to skills')} onClick={() => handleSelectSkill('')}>
            <Icon name="arrow" />
          </button>
        ) : <Icon name="library" />}
        <h1 id="library-title">{skill ? t(skill.title) : t(group.id === 'all' ? 'Library' : group.label)}</h1>
        {!skill && <input className="ui-input library-search" type="search" value={query}
          placeholder={t('Find skills…')} aria-label={t('Find skills…')} onChange={event => setQuery(event.target.value)} />}
      </header>

      {skill ? (
        <article className="library-reader" key={skill.id}>
          <Markdown remarkPlugins={[remarkGfm]} skipHtml
            urlTransform={url => /^https?:\/\//i.test(url) ? url : ''}
            components={{ a: ({ href, children }) => href
              ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
              : <span>{children}</span> }}>
            {skill.markdown}
          </Markdown>
        </article>
      ) : matches.length > 0 ? (
        <ul className="library-grid">
          {matches.map(item => {
            const category = LIBRARY_GROUPS.find(entry => entry.id === item.group);
            const icon = LIBRARY_SKILL_ICONS[item.id] ?? category?.icon ?? 'library';
            return (
              <li key={item.id}>
                <button className="ui-button library-card" type="button" onClick={() => handleSelectSkill(item.id)}>
                  <span className="library-card-top">
                    <span className="library-card-icon"><Icon name={icon} /></span>
                    {category && <span className="library-card-group">{t(category.label)}</span>}
                    <Icon name="arrow" className="library-card-arrow" />
                  </span>
                  <strong className="library-card-title">{t(item.title)}</strong>
                  <span className="library-card-description">{item.description}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p className="library-empty" role="status">{t(keyword ? 'No matching skills.' : 'No skills in this group yet.')}</p>}
    </section>
  );
}
