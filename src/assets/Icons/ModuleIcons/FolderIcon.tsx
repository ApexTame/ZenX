/**
 * Folder from Lucide, licensed under the ISC License.
 * Copyright Lucide Contributors. https://lucide.dev/license
 */
import type { IconProps } from '~/types/icons';

export default function FolderIcon(props: IconProps): React.JSX.Element {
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
      <path d="M20 20H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2Z" />
    </svg>
  );
}
