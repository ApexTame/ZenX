import type { ReactNode } from 'react';
import OfflineIcon from '~/assets/Icons/Kick/OfflineIcon';
import { nativeSidebarChildren } from '~/modules/layout/sidebars/core/kickSidebar';
import type { NativeSidebarElement, NativeSidebarRows } from '~/modules/layout/sidebars/core/kickSidebar';
import type { FollowedChannel } from '~/types/channel';

interface NativeChannelRowProps {
  sectionName: string;
  channel: FollowedChannel;
  templates: NativeSidebarRows;
  status?: string;
}

const TransientTemplateProps = [
  'ref',
  'onClick',
  'gaEventParams',
  'tooltipContent',
  'tooltipLabel',
  'aria-describedby',
  'data-state',
  'onBlur',
  'onFocus',
  'onMouseLeave',
  'onPointerDown',
  'onPointerLeave',
  'onPointerMove',
] as const;

function renderFallbackLinkRow(
  channel: FollowedChannel,
  sectionName: string,
  template: NativeSidebarElement,
  status?: string,
): ReactNode {
  const [avatar, information] = nativeSidebarChildren(template.props.children);
  if (!avatar || !information) return null;
  const [name, category] = nativeSidebarChildren(information.props.children);
  const viewers = nativeSidebarChildren(information.props.rightPart)[0];
  if (!name) return null;

  const { channelSlug: slug, username, profilePicture, categoryName, viewerCount, showViewerCount, isLive } = channel;
  const isActive = location.pathname === `/${slug}` || location.pathname.startsWith(`/${slug}/`);
  const linkProps = { ...template.props };
  for (const key of TransientTemplateProps) delete linkProps[key];

  return {
    ...template,
    key: slug,
    props: {
      ...linkProps,
      href: `/${slug}`,
      isActive,
      'data-testid': `zenx-sidebar-${sectionName}-${slug}`,
      children: [
        { ...avatar, props: { ...avatar.props, src: profilePicture, alt: username, isLive } },
        {
          ...information,
          props: {
            ...information.props,
            rightPart:
              isLive && viewers ? (
                { ...viewers, props: { ...viewers.props, count: viewerCount, showViewCount: showViewerCount } }
              ) : status ? null : (
                <OfflineIcon className="size-4 shrink-0 text-kick-asphaltBlack-700" />
              ),
            children: [
              {
                ...name,
                props: {
                  ...name.props,
                  children: (
                    <span className="zenx-sidebar-favorite" data-offline={!isLive || undefined}>
                      {username}
                    </span>
                  ),
                },
              },
              isLive && category ? { ...category, props: { ...category.props, children: categoryName } } : null,
            ],
          },
        },
      ],
    },
  };
}

export function NativeChannelRow({
  channel,
  sectionName,
  templates,
  status,
}: NativeChannelRowProps): React.JSX.Element | null {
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
  return renderFallbackLinkRow(channel, sectionName, templates.link, status) as React.JSX.Element | null;
}
