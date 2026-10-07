import { useEffect, useState } from 'react';
import { findFiberParent, findReactComponent, getReactHost, watchReactComponents } from '~/composables/UseReactHook';
import { findNativeFollowing, findNativeSidebar } from '~/modules/sidebars/nativeSidebar';
import type { NativeSidebar } from '~/modules/sidebars/nativeSidebar';
import type { FollowedChannel } from '~/types/channel';
import { readNativeFavoriteChannel } from '~/modules/sidebars/sidebar-favorites/nativeFavoriteChannels';

interface SidebarFavoriteHost {
  id: number;
  section: string;
  name: HTMLElement;
  channel: FollowedChannel;
}

export function useSidebarFavoriteHosts() {
  const [hosts, setHosts] = useState<SidebarFavoriteHost[]>([]);
  const [following, setFollowing] = useState<NativeSidebar | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const rows = new Map<HTMLElement, SidebarFavoriteHost>();
    const ids = new WeakMap<HTMLElement, number>();
    const templates = new WeakMap<HTMLElement, NativeSidebar>();
    let nextId = 0;
    const stopRows = watchReactComponents<Record<string, unknown>, SidebarFavoriteHost>({
      identify: (fiber) => {
        const props = fiber.memoizedProps;
        if (typeof fiber.type !== 'function' || !props) return null;
        const channel = readNativeFavoriteChannel(props);
        if (!channel) return null;
        const row = getReactHost(fiber);
        const nameFiber = findReactComponent<{ children?: string }>(
          (child) =>
            child.type === 'span' &&
            child.memoizedProps?.children === channel.username &&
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
        const section = typeof props.sectionName === 'string' ? props.sectionName : 'following';
        return { key: `${id}:${section}:${JSON.stringify(channel)}`, data: { id, section, name, channel } };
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
        const following = findNativeFollowing(fiber);
        if (!following) return null;
        const native = findNativeSidebar(fiber);
        if (native) templates.set(following.host, native);
        const template = native ?? templates.get(following.host);
        const sidebar = template ? { ...template, ...following } : null;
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
