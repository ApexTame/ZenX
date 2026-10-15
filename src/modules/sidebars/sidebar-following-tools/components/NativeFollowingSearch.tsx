import { Component, isValidElement } from 'react';
import type { ReactNode } from 'react';
import { replaceNativeSidebarChildren } from '~/modules/sidebars/nativeSidebar';

interface NativeFollowingSearchProps {
  children: ReactNode;
  initialSearching: boolean;
  restoreRowLimit: () => void;
}

function searchFollowingChildren(children: ReactNode): ReactNode {
  if (Array.isArray(children)) return children.map(searchFollowingChildren);
  if (!isValidElement<Record<string, unknown>>(children)) return children;

  const props = children.props;
  if (
    props.sectionName === 'following' ||
    'data-zenx-following-control' in props ||
    (typeof props.slug === 'string' && props.gaEvent === 'click_sidebar_offline_channel') ||
    props['data-testid'] === 'sidebar-show-more-following' ||
    props['data-testid'] === 'sidebar-show-less-following'
  )
    return null;

  if (typeof props.followingSearchActive === 'boolean')
    return {
      ...children,
      props: { ...props, followingSearchActive: true, children: searchFollowingChildren(props.children as ReactNode) },
    };

  return 'children' in props
    ? replaceNativeSidebarChildren(children, searchFollowingChildren(props.children as ReactNode))
    : children;
}

// Kick owns this render tree. A class keeps updates on its React instance without using ZenX hooks.
export class NativeFollowingSearch extends Component<NativeFollowingSearchProps, { searching: boolean }> {
  state = { searching: this.props.initialSearching };

  componentDidMount(): void {
    this.props.restoreRowLimit();
  }

  componentWillUnmount(): void {
    this.props.restoreRowLimit();
  }

  render(): ReactNode {
    return this.state.searching ? searchFollowingChildren(this.props.children) : this.props.children;
  }
}
