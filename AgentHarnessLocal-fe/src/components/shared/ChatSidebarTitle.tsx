import { useEffect, useRef } from 'react';

export function ChatSidebarTitle({ label }: { label: string }) {
  const frame = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const viewport = frame.current;
    const content = text.current;
    if (!viewport || !content) return;

    const measure = () => viewport.toggleAttribute('data-overflow', content.offsetWidth > viewport.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(content);
    measure();
    return () => observer.disconnect();
  }, []);

  return <span ref={frame} className="chat-sidebar-title"><span ref={text}>{label}</span></span>;
}
