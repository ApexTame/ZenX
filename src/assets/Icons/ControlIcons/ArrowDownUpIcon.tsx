/**
 * Lucide, licensed under ISC.
 * Copyright (c) Lucide Contributors. https://lucide.dev/license
 */
import type { IconProps } from '~/types/icons';

export default function ArrowDownUpIcon(props: IconProps): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="m3 16 4 4 4-4M7 20V4m14 4-4-4-4 4m4-4v16" />
    </svg>
  );
}
