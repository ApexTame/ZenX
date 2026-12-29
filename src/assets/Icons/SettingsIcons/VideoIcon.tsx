/**
 * Lucide Icons, licensed under ISC.
 * Copyright (c) 2026 Lucide Icons and Contributors.
 * https://github.com/lucide-icons/lucide/blob/main/LICENSE
 */
import { outlineIconDefaults } from '~/assets/Icons/outlineIconDefaults';
import type { IconProps } from '~/types/icons';

export default function VideoIcon(props: IconProps): React.JSX.Element {
  return (
    <svg width="24" height="24" {...outlineIconDefaults} xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
      <rect x="2" y="6" width="14" height="12" rx="2" />
    </svg>
  );
}
