/**
 * User Round from Lucide, licensed under the ISC License.
 * Copyright Lucide Contributors. https://lucide.dev/license
 */
import { outlineIconDefaults } from '~/assets/Icons/outlineIconDefaults';
import type { IconProps } from '~/types/icons';

export default function ProfileIcon(props: IconProps): React.JSX.Element {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" {...outlineIconDefaults} {...props}>
      <circle cx="12" cy="8" r="5" />
      <path d="M20 21a8 8 0 0 0-16 0" />
    </svg>
  );
}
