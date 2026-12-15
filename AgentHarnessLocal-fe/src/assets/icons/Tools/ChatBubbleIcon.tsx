import type { SVGProps } from 'react';

export function ChatBubbleIcon(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
    <path d="M20.5 11.4a8.5 8.5 0 1 0-15.2 5.2l-.8 3.6 3.7-1.2a8.5 8.5 0 0 0 12.3-7.6Z" />
    <path d="M8.5 14.5 12 8l3.5 6.5m-5.8-2.3h4.6" />
  </svg>;
}
