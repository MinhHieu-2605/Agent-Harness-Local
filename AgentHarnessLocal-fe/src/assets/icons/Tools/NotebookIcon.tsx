import type { SVGProps } from 'react';

export function NotebookIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <rect x="6" y="3" width="14" height="18" rx="2" />
      <path d="M4 7h4M4 12h4M4 17h4M11 8h5M11 12h5" />
    </svg>
  );
}
