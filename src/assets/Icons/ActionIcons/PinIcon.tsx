import type { IconProps } from '~/types/icons';

export default function PinIcon(props: IconProps): React.JSX.Element {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" fill="currentColor" {...props}>
      <path
        fill="currentColor"
        d="M15.625 12.25a5.63 5.63 0 0 0-3.375-5.152V3.25h2.25V1h-9v2.25h2.25v3.848a5.63 5.63 0 0 0-3.375 5.152v1.125h4.5v4.5L10 19l1.125-1.125v-4.5h4.5z"
      ></path>
    </svg>
  );
}
