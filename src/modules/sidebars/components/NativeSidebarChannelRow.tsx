import { NativeSidebarChannel } from '~/modules/sidebars/components/NativeSidebarChannel';
import type { NativeSidebarRows } from '~/modules/sidebars/nativeSidebar';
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
  const props = {
    slug: channel.channelSlug,
    username: channel.username,
    profilePicture: channel.profilePicture,
    categoryName: channel.categoryName,
    title: channel.sessionTitle,
    viewerCount: channel.isLive ? channel.viewerCount : undefined,
    showViewCount: channel.showViewerCount,
    sectionName,
    gaEvent: channel.isLive ? undefined : 'click_sidebar_offline_channel',
  };
  const row = channel.isLive ? templates.online : templates.offline;
  const link = channel.isLive ? templates.onlineLink : (templates.offlineLink ?? templates.onlineLink);
  return row ? (
    {
      ...row,
      key: channel.channelSlug,
      props: {
        ...row.props,
        ...props,
        ...(!channel.isLive && { isReserved: channel.isReserved === true }),
        gaEventParams: { channel_slug: channel.channelSlug, section: sectionName },
        'data-testid': `zenx-sidebar-${sectionName}-${channel.channelSlug}`,
      },
    }
  ) : link ? (
    <NativeSidebarChannel {...props} template={link} status={status} />
  ) : null;
}
