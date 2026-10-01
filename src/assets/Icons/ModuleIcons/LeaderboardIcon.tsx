/**
 * Chart No Axes Column Increasing from Lucide, licensed under the ISC License.
 * Copyright Lucide Contributors. https://lucide.dev/license
 */
import type { IconProps } from '~/types/icons';

export default function LeaderboardIcon(props: IconProps): React.JSX.Element {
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
      <path d="M5 21v-6" />
      <path d="M12 21V9" />
      <path d="M19 21V3" />
    </svg>
  );
}
