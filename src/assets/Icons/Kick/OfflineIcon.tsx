import type { IconProps } from '~/types/icons';

export default function OfflineIcon(props: IconProps): React.JSX.Element {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
      <path
        fill="currentColor"
        d="M14.92 8.4q.04-.26.06-.54l-1.45 1.46.01.03c.25.37.64.62 1.08.7a2.5 2.5 0 0 1-.45 4.94H7.84l-1.67 1.67h8a4.17 4.17 0 0 0 .75-8.26m3.18-6.5a.83.83 0 0 0-1.18 0l-2.8 2.8a5 5 0 0 0-4.11-2.2 5 5 0 0 0-4.92 5.9 4.16 4.16 0 0 0-1.95 7.28L1.91 16.9a.83.83 0 0 0 .59 1.41q.33 0 .6-.24l15-14.99a.83.83 0 0 0 0-1.17zM3.32 12.5c0-1.2.87-2.23 2.05-2.45.44-.07.83-.32 1.08-.7.25-.36.35-.8.26-1.24A3.33 3.33 0 0 1 10 4.17c1.27 0 2.35.7 2.92 1.75l-8.58 8.57c-.6-.45-1-1.17-1-1.98z"
      />
    </svg>
  );
}
