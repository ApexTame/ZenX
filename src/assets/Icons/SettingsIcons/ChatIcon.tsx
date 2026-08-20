/**
 * Font Awesome Free 7.3.1, licensed under CC BY 4.0.
 * Copyright 2026 Fonticons, Inc. https://fontawesome.com/license/free
 */
import type { IconProps } from '~/types/icons';

export default function ChatIcon(props: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 640 640" fill="currentColor" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d="M64 416L64 192C64 139 107 96 160 96L480 96C533 96 576 139 576 192L576 416C576 469 533 512 480 512L360 512C354.8 512 349.8 513.7 345.6 516.8L230.4 603.2C226.2 606.3 221.2 608 216 608C202.7 608 192 597.3 192 584L192 512L160 512C107 512 64 469 64 416zM128 416C128 424.8 135.2 432 144 432L496 432C504.8 432 512 424.8 512 416L512 192C512 183.2 504.8 176 496 176L144 176C135.2 176 128 183.2 128 192L128 416z" />
    </svg>
  );
}
