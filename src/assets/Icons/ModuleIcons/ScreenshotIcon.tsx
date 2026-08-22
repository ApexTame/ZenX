import type { IconProps } from '~/types/icons';

export default function ScreenshotIcon(props: IconProps): React.JSX.Element {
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
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m7 16 3-3 2.5 2.5 2-2L18 17" />
    </svg>
  );
}
