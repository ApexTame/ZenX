import type { ReactNode } from 'react';
import OfflineIcon from '~/assets/Icons/Kick/OfflineIcon';
import { nativeSidebarChildren } from '~/modules/layout/sidebars/nativeSidebar';
import type { NativeSidebarElement } from '~/modules/layout/sidebars/nativeSidebar';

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

const transientTemplateProps = [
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

export function NativeSidebarChannel(props: NativeSidebarChannelProps): ReactNode {
  const { template, slug, username, profilePicture, categoryName, viewerCount, showViewCount } = props;
  const [avatar, information] = nativeSidebarChildren(template.props.children);
  if (!avatar || !information) return null;
  const [name, category] = nativeSidebarChildren(information.props.children);
  const viewers = nativeSidebarChildren(information.props.rightPart)[0];
  if (!name) return null;

  const live = typeof viewerCount === 'number';
  const isActive = location.pathname === `/${slug}` || location.pathname.startsWith(`/${slug}/`);
  const linkProps = { ...template.props };
  for (const key of transientTemplateProps) delete linkProps[key];

  return {
    ...template,
    key: slug,
    props: {
      ...linkProps,
      href: `/${slug}`,
      isActive,
      'data-testid': `zenx-sidebar-${props.sectionName}-${slug}`,
      children: [
        { ...avatar, props: { ...avatar.props, src: profilePicture, alt: username, isLive: live } },
        {
          ...information,
          props: {
            ...information.props,
            rightPart:
              live && viewers ? (
                { ...viewers, props: { ...viewers.props, count: viewerCount, showViewCount } }
              ) : props.status ? null : (
                <OfflineIcon className="size-4 shrink-0 text-kick-asphaltBlack-700" />
              ),
            children: [
              {
                ...name,
                props: {
                  ...name.props,
                  children: (
                    <span className="zenx-sidebar-favorite" data-offline={!live || undefined}>
                      {username}
                    </span>
                  ),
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
