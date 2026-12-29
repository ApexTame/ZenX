/**
 * Bookmark from Lucide, licensed under the ISC License.
 * Copyright Lucide Contributors. https://lucide.dev/license
 */
import { outlineIconDefaults } from '~/assets/Icons/outlineIconDefaults';
import type { IconProps } from '~/types/icons';

export default function BookmarkIcon(props: IconProps): React.JSX.Element {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" {...outlineIconDefaults} {...props}>
      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  );
}
