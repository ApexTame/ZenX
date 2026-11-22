import { ComponentPortal } from '~/modules/mountComponent';
import { useSidebarRows } from '~/modules/layout/sidebars/sidebarHosts';
import { useSidebarFavorites } from '~/modules/layout/sidebars/sidebar-favorites/useSidebarFavorites';
import { useNativeSidebar } from '~/modules/layout/sidebars/useNativeSidebar';
import { SidebarPin } from '~/modules/layout/sidebars/sidebar-favorites/components/SidebarPin';

export function SidebarFavorites(): React.JSX.Element | null {
  const rows = useSidebarRows();
  const settings = useSidebarFavorites();
  const { expanded } = useNativeSidebar();
  const pinned = new Set(settings.channels.map(({ slug }) => slug));
  if (!expanded) return null;
  return (
    <>
      {rows.map(({ id, name, channel }) =>
        name ? (
          <ComponentPortal key={id} target={name}>
            <SidebarPin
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
