import { findReactComponent, getReactHost, watchReactComponents } from '~/composables/UseReactHook';
import { mountComponent } from '~/modules/mountComponent';
import { SidebarLastLive } from '~/modules/sidebars/sidebar-last-live/components/SidebarLastLive';
import { invalidateLastLiveTime, subscribeLastLiveTime } from '~/modules/sidebars/sidebar-last-live/lastLiveCache';

interface SidebarChannelProps {
  slug: string;
  username: string;
  gaEvent?: string;
  sectionName?: string;
  viewerCount?: number;
}

export function mountSidebarLastLive(): () => void {
  return watchReactComponents<SidebarChannelProps, { slug: string; host: HTMLElement | null; live: boolean }>({
    identify: (fiber) => {
      const channel = fiber.memoizedProps;
      if (
        typeof fiber.type !== 'function' ||
        typeof channel?.slug !== 'string' ||
        typeof channel.username !== 'string'
      ) {
        return null;
      }
      const live =
        (channel.sectionName === 'following' || channel.sectionName === 'zenx-favorites') &&
        typeof channel.viewerCount === 'number';
      if (live) return { key: `${channel.slug}:live`, data: { slug: channel.slug, host: null, live } };
      if (channel.gaEvent !== 'click_sidebar_offline_channel') return null;
      const name = findReactComponent<{ children?: string }>(
        (child) => child.type === 'span' && child.memoizedProps?.children === channel.username,
        fiber,
      );
      const host = name && getReactHost(name)?.parentElement;
      return { key: `${channel.slug}:${Boolean(host)}`, data: { slug: channel.slug, host: host ?? null, live } };
    },
    hook: (_fiber, { slug, host, live }) => {
      if (live) {
        invalidateLastLiveTime(slug);
        return (): void => undefined;
      }
      const stop = subscribeLastLiveTime(slug, (): void => undefined);
      const mount = host ? mountComponent(host, <SidebarLastLive channelSlug={slug} />) : null;
      return (): void => {
        mount?.unmount();
        stop();
      };
    },
  });
}
