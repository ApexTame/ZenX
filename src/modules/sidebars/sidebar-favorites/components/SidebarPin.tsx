import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import PinOffIcon from '~/assets/Icons/ActionIcons/PinOffIcon';
import { useCallback } from 'react';
import { toggleSidebarFavorite } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';
import type { SidebarFavorite } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';

interface SidebarPinProps {
  channel: Omit<SidebarFavorite, 'groupId'>;
  pinned: boolean;
}

export function SidebarPin({ channel, pinned }: SidebarPinProps): React.JSX.Element {
  const label = `${pinned ? 'Unpin' : 'Pin'} ${channel.username}`;
  const ref = useCallback(
    (element: HTMLSpanElement | null) => {
      if (!element) return;
      const click = (event: MouseEvent): void => {
        event.preventDefault();
        event.stopImmediatePropagation();
        toggleSidebarFavorite(channel);
      };
      const keydown = (event: KeyboardEvent): void => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) toggleSidebarFavorite(channel);
      };
      element.addEventListener('click', click, true);
      element.addEventListener('keydown', keydown, true);
      return (): void => {
        element.removeEventListener('click', click, true);
        element.removeEventListener('keydown', keydown, true);
      };
    },
    [channel],
  );
  return (
    <span
      ref={ref}
      className="zenx-sidebar-pin"
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={pinned}
      title={label}
    >
      {pinned ? <PinOffIcon aria-hidden="true" /> : <PinIcon aria-hidden="true" />}
    </span>
  );
}
