import { NativeSidebarChannel } from '~/modules/sidebars/components/NativeSidebarChannel';
import type { NativeSidebarElement } from '~/modules/sidebars/nativeSidebar';
import type { FollowedChannel } from '~/types/channel';

interface NativeFollowingChannelProps {
  sectionName: 'following';
  channel: FollowedChannel;
  liveTemplate: NativeSidebarElement | undefined;
  linkTemplate: NativeSidebarElement;
}

export function NativeFollowingChannel({
  channel,
  liveTemplate,
  linkTemplate,
}: NativeFollowingChannelProps): React.JSX.Element {
  const props = {
    slug: channel.channelSlug,
    username: channel.username,
    profilePicture: channel.profilePicture,
    categoryName: channel.categoryName,
    title: channel.sessionTitle,
    viewerCount: channel.isLive ? channel.viewerCount : undefined,
    showViewCount: channel.showViewerCount,
    sectionName: 'following',
    gaEvent: channel.isLive ? undefined : 'click_sidebar_offline_channel',
  };
  return channel.isLive && liveTemplate ? (
    {
      ...liveTemplate,
      key: channel.channelSlug,
      props: {
        ...liveTemplate.props,
        ...props,
        gaEventParams: { channel_slug: channel.channelSlug, section: 'following' },
        'data-testid': `sidebar-following-${channel.channelSlug}`,
      },
    }
  ) : (
    <NativeSidebarChannel {...props} template={linkTemplate} />
  );
}
