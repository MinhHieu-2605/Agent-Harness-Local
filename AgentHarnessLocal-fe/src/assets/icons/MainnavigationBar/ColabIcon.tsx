import type { SVGProps } from 'react';
import colabLogo from '../../logos/google-colab.png';

export function ColabIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <image href={colabLogo} width="24" height="24" />
    </svg>
  );
}
