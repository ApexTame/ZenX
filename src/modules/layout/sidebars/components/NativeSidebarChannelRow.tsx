import { NativeSidebarChannel } from '~/modules/layout/sidebars/components/NativeSidebarChannel';
import type { NativeSidebarRows } from '~/modules/layout/sidebars/nativeSidebar';
import type { FollowedChannel } from '~/types/channel';

interface NativeSidebarChannelRowProps {
  sectionName: string;
  channel: FollowedChannel;
  templates: NativeSidebarRows;
  status?: string;
}

export function NativeSidebarChannelRow({
  channel,
  sectionName,
  templates,
  status,
}: NativeSidebarChannelRowProps): React.JSX.Element | null {
  const testId = `zenx-sidebar-${sectionName}-${channel.channelSlug}`;
  const gaEventParams = { channel_slug: channel.channelSlug, section: sectionName };

  if (channel.isLive && templates.online) {
    return {
      ...templates.online,
      key: channel.channelSlug,
      props: {
        ...templates.online.props,
        channelId: channel.channelId,
        slug: channel.channelSlug,
        username: channel.username,
        profilePicture: channel.profilePicture,
        categoryName: channel.categoryName,
        title: channel.sessionTitle,
        viewerCount: channel.viewerCount,
        showViewCount: channel.showViewerCount,
        sectionName,
        gaEventParams,
        'data-testid': testId,
      },
    };
  }

  if (!channel.isLive && templates.offline) {
    return {
      ...templates.offline,
      key: channel.channelSlug,
      props: {
        ...templates.offline.props,
        slug: channel.channelSlug,
        username: channel.username,
        profilePicture: channel.profilePicture,
        isReserved: channel.isReserved === true,
        gaEvent: 'click_sidebar_offline_channel',
        gaEventParams,
        'data-testid': testId,
      },
    };
  }

  if (!templates.link) return null;

  return (
    <NativeSidebarChannel
      slug={channel.channelSlug}
      username={channel.username}
      profilePicture={channel.profilePicture}
      categoryName={channel.categoryName}
      title={channel.sessionTitle}
      viewerCount={channel.isLive ? channel.viewerCount : undefined}
      showViewCount={channel.showViewerCount}
      sectionName={sectionName}
      gaEvent={channel.isLive ? undefined : 'click_sidebar_offline_channel'}
      status={status}
      template={templates.link}
    />
  );
}
