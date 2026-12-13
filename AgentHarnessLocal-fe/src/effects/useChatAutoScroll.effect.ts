// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều hướng trong vùng cuộn của chat ===
import {useEffect, useRef, useState} from 'react';
import type {RefObject} from 'react';
import {CHAT_SCROLL_END_TOLERANCE, CHAT_SCROLL_JUMP_THRESHOLD} from '../config/chat.config';

export function useChatAutoScroll(ref: RefObject<HTMLDivElement | null>, sessionId?: string) {
  const pinned = useRef(true);
  const [showJump, setShowJump] = useState(false);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Bám cuối khi đang đọc cuối và giữ vị trí khi đọc tin cũ ===
  useEffect(() => {
    const scroll = ref.current;
    const list = scroll?.querySelector('.chat-messages');
    if (!scroll || !list) return;
    const track = () => {
      const remaining = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop;
      pinned.current = remaining <= CHAT_SCROLL_END_TOLERANCE;
      setShowJump(remaining > CHAT_SCROLL_JUMP_THRESHOLD);
    };
    const follow = () => {
      if (pinned.current) scroll.scrollTop = scroll.scrollHeight;
      track();
    };
    pinned.current = true;
    scroll.addEventListener('scroll', track, {passive: true});
    const observer = new ResizeObserver(follow);
    observer.observe(list);
    observer.observe(scroll);
    follow();
    return () => {
      scroll.removeEventListener('scroll', track);
      observer.disconnect();
    };
  }, [ref, sessionId]);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Cuộn bên trong chat theo cấu hình chuyển động ===
  function jumpToBottom() {
    const scroll = ref.current;
    if (!scroll) return;
    scroll.scrollTo({top: scroll.scrollHeight, behavior: 'instant'});
    pinned.current = true;
    setShowJump(false);
  }

  function jumpToMessage(id: string) {
    const scroll = ref.current;
    const message = scroll?.querySelector<HTMLElement>(`[data-chat-message-id="${CSS.escape(id)}"]`);
    if (!scroll || !message) return;
    const inset = Number.parseFloat(getComputedStyle(scroll).paddingTop) || 0;
    const top = scroll.scrollTop + message.getBoundingClientRect().top - scroll.getBoundingClientRect().top - inset;
    pinned.current = false;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const motion = document.documentElement.dataset.motion;
    scroll.scrollTo({top, behavior: reduce || motion === 'off' || motion === 'reduced' ? 'instant' : 'smooth'});
  }

  return {showJump, jumpToBottom, jumpToMessage};
}
