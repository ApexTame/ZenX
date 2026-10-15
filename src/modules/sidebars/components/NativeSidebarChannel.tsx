import type { ReactNode } from 'react';
import OfflineIcon from '~/assets/Icons/Kick/OfflineIcon';
import { nativeSidebarChildren } from '~/modules/sidebars/nativeSidebar';
import type { NativeSidebarElement } from '~/modules/sidebars/nativeSidebar';

interface NativeSidebarChannelProps {
  slug: string;
  username: string;
  profilePicture: string;
  categoryName: string;
  title: string;
  viewerCount?: number;
  showViewCount: boolean;
  sectionName: string;
  gaEvent?: string;
  status?: string;
  template: NativeSidebarElement;
}

export function NativeSidebarChannel(props: NativeSidebarChannelProps): ReactNode {
  const { template, slug, username, profilePicture, categoryName, title, viewerCount, showViewCount } = props;
  const [avatar, information] = nativeSidebarChildren(template.props.children);
  if (!avatar || !information) return null;
  const [name, category] = nativeSidebarChildren(information.props.children);
  const viewers = nativeSidebarChildren(information.props.rightPart)[0];
  if (!name) return null;
  const live = typeof viewerCount === 'number';
  const tooltip = nativeSidebarChildren(template.props.tooltipContent)[0];
  const linkProps = { ...template.props };
  delete linkProps.ref;
  delete linkProps.onClick;
  delete linkProps.gaEventParams;
  if (!live) delete linkProps.tooltipContent;
  return {
    ...template,
    key: slug,
    props: {
      ...linkProps,
      href: `/${slug}`,
      isActive: location.pathname === `/${slug}` || location.pathname.startsWith(`/${slug}/`),
      'data-testid': `zenx-sidebar-${props.sectionName}-${slug}`,
      ...(live && template.props.tooltipContent && tooltip
        ? {
            tooltipContent: {
              ...tooltip,
              props: { ...tooltip.props, username, category: categoryName, title, viewerCount, showViewCount },
            },
          }
        : {}),
      children: [
        { ...avatar, props: { ...avatar.props, src: profilePicture, alt: username, isLive: live } },
        {
          ...information,
          props: {
            ...information.props,
            rightPart:
              live && viewers ? (
                { ...viewers, props: { ...viewers.props, count: viewerCount, showViewCount } }
              ) : props.status ? null : template.props.tooltipContent ? (
                <OfflineIcon className="size-4 shrink-0 text-kick-asphaltBlack-700" />
              ) : (
                information.props.rightPart
              ),
            children: [
              {
                ...name,
                props: {
                  ...name.props,
                  children: <span className={`zenx-sidebar-favorite${live ? '' : ' offline'}`}>{username}</span>,
                },
              },
              live && category ? { ...category, props: { ...category.props, children: categoryName } } : null,
            ],
          },
        },
      ],
    },
  };
}
