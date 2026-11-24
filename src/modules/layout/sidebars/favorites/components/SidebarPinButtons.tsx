import { useCallback } from 'react';
import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import PinOffIcon from '~/assets/Icons/ActionIcons/PinOffIcon';
import { ComponentPortal } from '~/modules/mountComponent';
import { useNativeSidebar, useSidebarRows } from '~/modules/layout/sidebars/core/sidebarStore';
import type { SidebarFavorite } from '~/modules/layout/sidebars/core/sidebarTypes';
import { toggleSidebarFavorite, useSidebarFavorites } from '~/modules/layout/sidebars/favorites/favoritesStore';

interface PinButtonProps {
  channel: Omit<SidebarFavorite, 'groupId'>;
  pinned: boolean;
  live: boolean;
}

function PinButton({ channel, pinned, live }: PinButtonProps): React.JSX.Element {
  const label = `${pinned ? 'Unpin' : 'Pin'} ${channel.username}`;
  const ref = useCallback(
    (element: HTMLSpanElement | null) => {
      if (!element) return;
      const onClick = (event: MouseEvent): void => {
        event.preventDefault();
        event.stopImmediatePropagation();
        toggleSidebarFavorite(channel);
      };
      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) toggleSidebarFavorite(channel);
      };
      element.addEventListener('click', onClick, true);
      element.addEventListener('keydown', onKeyDown, true);
      return (): void => {
        element.removeEventListener('click', onClick, true);
        element.removeEventListener('keydown', onKeyDown, true);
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
      title={live ? label : undefined}
    >
      {pinned ? <PinOffIcon aria-hidden="true" /> : <PinIcon aria-hidden="true" />}
    </span>
  );
}

export function SidebarPinButtons(): React.JSX.Element | null {
  const rows = useSidebarRows();
  const settings = useSidebarFavorites();
  const { expanded } = useNativeSidebar();
  if (!expanded) return null;

  const pinned = new Set(settings.channels.map(({ slug }) => slug));
  return (
    <>
      {rows.map(({ id, name, channel }) =>
        name ? (
          <ComponentPortal key={id} target={name}>
            <PinButton
              pinned={pinned.has(channel.channelSlug)}
              live={channel.isLive}
              channel={{
                slug: channel.channelSlug,
                username: channel.username,
                profilePicture: channel.profilePicture,
              }}
            />
          </ComponentPortal>
        ) : null,
      )}
    </>
  );
}
