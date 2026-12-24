// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều hướng trong vùng cuộn của chat ===
import {useEffect, useRef, useState} from 'react';
import type {RefObject} from 'react';
import {CHAT_SCROLL_END_TOLERANCE, CHAT_SCROLL_JUMP_THRESHOLD} from '../config/chat.config';

export function useChatAutoScroll(ref: RefObject<HTMLDivElement | null>, sessionId?: string) {
  const pinned = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const jumpVisible = useRef(false);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Bám cuối khi đang đọc cuối và giữ vị trí khi đọc tin cũ ===
  useEffect(() => {
    const scroll = ref.current;
    const list = scroll?.querySelector('.chat-messages');
    if (!scroll || !list) return;
    let anchorFrame: number | undefined;
    let scrollFrame: number | undefined;
    const track = () => {
      const remaining = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop;
      if (anchorFrame === undefined) pinned.current = remaining <= CHAT_SCROLL_END_TOLERANCE;
      const next = remaining > CHAT_SCROLL_JUMP_THRESHOLD;
      if (jumpVisible.current !== next) {
        jumpVisible.current = next;
        setShowJump(next);
      }
    };
    const scheduleTracking = () => {
      if (scrollFrame !== undefined) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = undefined;
        track();
      });
    };
    const follow = () => {
      if (pinned.current) scroll.scrollTop = scroll.scrollHeight;
      scheduleTracking();
    };
    // Preserve the position of the header for both opening and closing a log.
    const preserveLogHeader = (event: MouseEvent) => {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const summary = event.target.closest('summary');
      if (!summary?.parentElement?.matches('details.chat-activity-summary, details.agent-raw-tool')) return;
      const top = summary.getBoundingClientRect().top;
      pinned.current = false;
      if (anchorFrame !== undefined) cancelAnimationFrame(anchorFrame);
      anchorFrame = requestAnimationFrame(() => {
        if (summary.isConnected) {
          const displacement = summary.getBoundingClientRect().top - top;
          if (Math.abs(displacement) > 0.5) scroll.scrollTop += displacement;
        }
        track();
        anchorFrame = undefined;
      });
    };
    pinned.current = true;
    scroll.addEventListener('click', preserveLogHeader);
    scroll.addEventListener('scroll', scheduleTracking, {passive: true});
    const observer = new ResizeObserver(follow);
    observer.observe(list);
    observer.observe(scroll);
    follow();
    return () => {
      if (anchorFrame !== undefined) cancelAnimationFrame(anchorFrame);
      scroll.removeEventListener('click', preserveLogHeader);
      scroll.removeEventListener('scroll', scheduleTracking);
      if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame);
      observer.disconnect();
    };
  }, [ref, sessionId]);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Cuộn bên trong chat theo cấu hình chuyển động ===
  function jumpToBottom() {
    const scroll = ref.current;
    if (!scroll) return;
    scroll.scrollTo({top: scroll.scrollHeight, behavior: 'instant'});
    pinned.current = true;
    jumpVisible.current = false;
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
