import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ComponentPortal } from '~/modules/mountComponent';
import { mountNativeSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/mountNativeSidebarFavorites';
import { useSidebarFavoriteHosts } from '~/modules/sidebars/sidebar-favorites/useSidebarFavoriteHosts';
import { useSidebarFavoriteChannels } from '~/modules/sidebars/sidebar-favorites/useSidebarFavoriteChannels';
import { useSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/useSidebarFavorites';
import { SidebarPin } from '~/modules/sidebars/sidebar-favorites/components/SidebarPin';

export function SidebarFavorites(): React.JSX.Element {
  const settings = useSidebarFavorites();
  const pinned = useMemo(() => new Set(settings.channels.map(({ slug }) => slug)), [settings.channels]);
  const { hosts, following, expanded } = useSidebarFavoriteHosts();
  const { channels: fetched, error } = useSidebarFavoriteChannels(settings.channels);
  const native = useRef<ReturnType<typeof mountNativeSidebarFavorites> | null>(null);
  const channels = useMemo(() => {
    const channels = new Map(fetched);
    const nativeChannels = new Set<string>();
    hosts.forEach(({ channel, section }) => {
      if (section === 'zenx-favorites') return;
      if (section === 'following' || !nativeChannels.has(channel.channelSlug))
        channels.set(channel.channelSlug, channel);
      nativeChannels.add(channel.channelSlug);
    });
    return channels;
  }, [fetched, hosts]);

  useLayoutEffect(() => {
    if (!following) return;
    const mount = mountNativeSidebarFavorites(following);
    native.current = mount;
    return (): void => {
      mount.unmount();
      native.current = null;
    };
  }, [following]);

  useEffect(() => {
    native.current?.render({ settings, channels, error });
  }, [settings, channels, error, following]);

  return (
    <>
      {expanded
        ? hosts.map(({ id, name, channel }) => (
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
          ))
        : null}
    </>
  );
}
