import type { SVGProps } from 'react';

export function SelectChatsIcon(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
    <path d="M7 4h12a1 1 0 0 1 1 1v12M16 8H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1Z" />
    <path d="m7.5 14 2 2 4-4" />
  </svg>;
}

export function ChatRunningIcon(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
    <circle cx="12" cy="12" r="9" opacity=".25" />
    <path d="M12 3a9 9 0 0 1 9 9" className="chat-running-arc" />
    <path d="M10 8v8m4-6v4" />
  </svg>;
}
