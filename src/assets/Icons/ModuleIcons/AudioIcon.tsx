/**
 * Audio Lines from Lucide, licensed under the ISC License.
 * Copyright Lucide Contributors. https://lucide.dev/license
 */
import type { IconProps } from '~/types/icons';

interface AudioIconProps extends IconProps {
  slashed?: boolean;
}

export default function AudioIcon({ slashed = false, ...props }: AudioIconProps): React.JSX.Element {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M2 10v3" />
      <path d="M6 6v11" />
      <path d="M10 3v18" />
      <path d="M14 8v7" />
      <path d="M18 5v13" />
      <path d="M22 10v3" />
      {slashed && <path d="M3 3 21 21" strokeWidth="2.5" />}
    </svg>
  );
}
