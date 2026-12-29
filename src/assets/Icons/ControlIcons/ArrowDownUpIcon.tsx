/**
 * Lucide, licensed under ISC.
 * Copyright (c) Lucide Contributors. https://lucide.dev/license
 */
import { outlineIconDefaults } from '~/assets/Icons/outlineIconDefaults';
import type { IconProps } from '~/types/icons';

export default function ArrowDownUpIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...outlineIconDefaults} {...props}>
      <path d="m3 16 4 4 4-4M7 20V4m14 4-4-4-4 4m4-4v16" />
    </svg>
  );
}
