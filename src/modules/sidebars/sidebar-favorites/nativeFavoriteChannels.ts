import { isValidElement } from 'react';
import type { ReactNode } from 'react';
import type { FollowedChannel } from '~/types/channel';
import { replaceNativeSidebarChildren } from '~/modules/sidebars/nativeSidebar';

export function readNativeFavoriteChannel(props: Record<string, unknown>): FollowedChannel | null {
  if (typeof props.slug !== 'string' || typeof props.username !== 'string') return null;
  if (!props.sectionName && props.gaEvent !== 'click_sidebar_offline_channel') return null;
  return {
    channelSlug: props.slug.toLowerCase(),
    username: props.username,
    profilePicture: typeof props.profilePicture === 'string' ? props.profilePicture : '',
    categoryName: typeof props.categoryName === 'string' ? props.categoryName : '',
    sessionTitle: typeof props.title === 'string' ? props.title : '',
    isLive: props.gaEvent !== 'click_sidebar_offline_channel' && typeof props.viewerCount === 'number',
    viewerCount: typeof props.viewerCount === 'number' ? props.viewerCount : 0,
    showViewerCount: props.showViewCount !== false,
  };
}

export function filterPinnedFollowing(
  children: ReactNode,
  pinned: Set<string>,
  channels: Map<string, FollowedChannel>,
): ReactNode {
  if (Array.isArray(children)) return children.map((child) => filterPinnedFollowing(child, pinned, channels));
  if (!isValidElement<Record<string, unknown>>(children)) return children;
  const props = children.props;
  const channel = readNativeFavoriteChannel(props);
  const slug = typeof props.slug === 'string' ? props.slug.toLowerCase() : null;
  if (
    slug &&
    (props.sectionName === 'following' || props.gaEvent === 'click_sidebar_offline_channel') &&
    pinned.has(slug)
  ) {
    // Keep native status updates even though this Following row is rendered in Favorites.
    if (channel && (typeof props.viewerCount === 'number' || props.gaEvent === 'click_sidebar_offline_channel')) {
      const previous = channels.get(slug);
      channels.set(slug, {
        ...channel,
        profilePicture: channel.profilePicture || previous?.profilePicture || '',
        categoryName: channel.categoryName || previous?.categoryName || '',
        sessionTitle: channel.sessionTitle || previous?.sessionTitle || '',
      });
    }
    return null;
  }
  return 'children' in props
    ? replaceNativeSidebarChildren(children, filterPinnedFollowing(props.children as ReactNode, pinned, channels))
    : children;
}
