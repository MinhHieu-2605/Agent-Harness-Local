import type { SVGProps } from 'react';

export function ModelPreviewIcon(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
    <path d="M11 5a2.7 2.7 0 0 0-5.2-.8 3.5 3.5 0 0 0-3 4.5 3.5 3.5 0 0 0 0 6.2 3.5 3.5 0 0 0 3 4.6 2.7 2.7 0 0 0 5.2-.9Z" />
    <path d="M6 4.4V6a2.1 2.1 0 0 0 2 2.2M3 8.7c.9-.4 2-.2 2.7.4m.1 10.4v-1.7a2.2 2.2 0 0 1 2.1-2.2M11 8h3l2-2h2m-7 6h8m-8 4h3l2 2h2" />
    <circle cx="19.5" cy="6" r="1.5" />
    <circle cx="20.5" cy="12" r="1.5" />
    <circle cx="19.5" cy="18" r="1.5" />
  </svg>;
}
