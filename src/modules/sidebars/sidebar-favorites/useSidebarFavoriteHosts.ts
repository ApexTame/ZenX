import { useEffect, useState } from 'react';
import { findFiberParent, findReactComponent, getReactHost, watchReactComponents } from '~/composables/UseReactHook';
import { findNativeSidebar } from '~/modules/sidebars/sidebar-favorites/nativeSidebar';
import type { NativeSidebar } from '~/modules/sidebars/sidebar-favorites/nativeSidebar';
import type { FollowedChannel } from '~/types/channel';

interface SidebarChannelProps {
  slug?: string;
  username?: string;
  profilePicture?: string;
  categoryName?: string;
  title?: string;
  viewerCount?: number;
  showViewCount?: boolean;
  sectionName?: string;
  gaEvent?: string;
}

interface SidebarFavoriteHost {
  id: number;
  section: string;
  row: HTMLElement;
  name: HTMLElement;
  link: HTMLElement;
  channel: FollowedChannel;
}

export function useSidebarFavoriteHosts() {
  const [hosts, setHosts] = useState<SidebarFavoriteHost[]>([]);
  const [following, setFollowing] = useState<NativeSidebar | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const rows = new Map<HTMLElement, SidebarFavoriteHost>();
    const ids = new WeakMap<HTMLElement, number>();
    let nextId = 0;
    const stopRows = watchReactComponents<SidebarChannelProps, SidebarFavoriteHost>({
      identify: (fiber) => {
        const props = fiber.memoizedProps;
        if (typeof fiber.type !== 'function' || typeof props?.slug !== 'string' || typeof props.username !== 'string')
          return null;
        if (!props.sectionName && props.gaEvent !== 'click_sidebar_offline_channel') return null;
        const row = getReactHost(fiber);
        const nameFiber = findReactComponent<{ children?: string }>(
          (child) =>
            child.type === 'span' &&
            child.memoizedProps?.children === props.username &&
            child.stateNode instanceof HTMLElement &&
            row?.contains(child.stateNode) === true,
          fiber,
        );
        const name = nameFiber && getReactHost(nameFiber);
        const linkFiber = findFiberParent(nameFiber, (child) => child.type === 'a');
        const link = linkFiber && getReactHost(linkFiber);
        if (!row || !name || !link) return null;
        const id = ids.get(name) ?? nextId++;
        ids.set(name, id);
        const channel: FollowedChannel = {
          channelSlug: props.slug.toLowerCase(),
          username: props.username,
          profilePicture: props.profilePicture ?? '',
          categoryName: props.categoryName ?? '',
          sessionTitle: props.title ?? '',
          isLive: props.gaEvent !== 'click_sidebar_offline_channel' && typeof props.viewerCount === 'number',
          viewerCount: props.viewerCount ?? 0,
          showViewerCount: props.showViewCount !== false,
        };
        const section = props.sectionName ?? 'following';
        return { key: `${id}:${section}:${JSON.stringify(channel)}`, data: { id, section, row, name, link, channel } };
      },
      hook: (_fiber, host) => {
        rows.set(host.name, host);
        setHosts([...rows.values()]);
        return (): void => {
          rows.delete(host.name);
          setHosts([...rows.values()]);
        };
      },
    });
    const stopFollowing = watchReactComponents<object, NativeSidebar>({
      identify: (fiber) => {
        if (fiber.type !== 'section') return null;
        const sidebar = findNativeSidebar(fiber);
        return sidebar ? { key: 'following', data: sidebar } : null;
      },
      hook: (_fiber, sidebar) => {
        const host = sidebar.host;
        const resize = new ResizeObserver(() => setExpanded(host.getBoundingClientRect().width >= 100));
        resize.observe(host);
        setFollowing(sidebar);
        setExpanded(host.getBoundingClientRect().width >= 100);
        return (): void => {
          resize.disconnect();
          setFollowing((current) => (current?.host === host ? null : current));
        };
      },
    });
    return (): void => {
      stopRows();
      stopFollowing();
    };
  }, []);

  return { hosts, following, expanded };
}
