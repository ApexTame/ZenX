import { Component, isValidElement } from 'react';
import type { ReactNode } from 'react';
import { NativeSidebarSortButton } from '~/modules/sidebars/sidebar-following-tools/components/NativeSidebarSortButton';
import { NativeSidebarTabs } from '~/modules/sidebars/sidebar-following-tools/components/NativeSidebarTabs';
import { NativeFollowingChannel } from '~/modules/sidebars/sidebar-following-tools/components/NativeFollowingChannel';
import type { SidebarTab } from '~/modules/sidebars/sidebar-following-tools/components/NativeSidebarTabs';
import { sortFollowingChannels } from '~/modules/sidebars/sidebar-following-tools/sortFollowingChannels';
import { nativeSidebarChildren, replaceNativeSidebarChildren } from '~/modules/sidebars/nativeSidebar';
import type { NativeSidebarElement } from '~/modules/sidebars/nativeSidebar';
import type { NativeSidebarStore } from '~/modules/sidebars/sidebar-following-tools/nativeSidebarStore';
import type { NativeFollowingSnapshot } from '~/modules/sidebars/sidebar-following-tools/nativeFollowingQuery';

function filterPagination(children: ReactNode, showMore: boolean, showLess: boolean): ReactNode {
  if (Array.isArray(children)) return children.map((child) => filterPagination(child, showMore, showLess));
  if (!isValidElement<Record<string, unknown>>(children)) return children;
  const testId = children.props['data-testid'];
  if (
    (testId === 'sidebar-show-more-following' && !showMore) ||
    (testId === 'sidebar-show-less-following' && !showLess)
  )
    return null;
  return 'children' in children.props
    ? replaceNativeSidebarChildren(children, filterPagination(children.props.children as ReactNode, showMore, showLess))
    : children;
}

export interface FollowingSidebarView extends NativeFollowingSnapshot {
  tabs: boolean;
  sort: boolean;
  ascending: boolean;
  tab: SidebarTab;
  pinned: Set<string>;
}

interface NativeFollowingSidebarProps {
  children: ReactNode;
  containerType: unknown;
  template: NativeSidebarElement | null;
  offlineTemplate: NativeSidebarElement | null;
  sidebarStore: NativeSidebarStore;
  initialView: FollowingSidebarView;
  followingSearchActive: boolean;
  rowLimit: number;
  restoreRowLimit: () => void;
  onSelectTab: (tab: SidebarTab) => void;
  onToggleSort: () => void;
  onRetry: () => void;
}

// Kick renders this class with its own React instance; do not add ZenX hooks here.
export class NativeFollowingSidebar extends Component<
  NativeFollowingSidebarProps,
  { view: FollowingSidebarView | null; expanded: boolean }
> {
  state = {
    view: this.props.initialView as FollowingSidebarView | null,
    expanded: this.props.sidebarStore.getState().state === 'open',
  };
  private unsubscribe: (() => void) | null = null;

  componentDidMount(): void {
    this.props.restoreRowLimit();
    this.unsubscribe = this.props.sidebarStore.subscribe(this.updateExpanded);
    this.updateExpanded();
  }

  private updateExpanded = (): void => {
    const expanded = this.props.sidebarStore.getState().state === 'open';
    if (expanded !== this.state.expanded) this.setState({ expanded });
  };

  componentWillUnmount(): void {
    this.cleanup();
    this.props.restoreRowLimit();
  }

  private cleanup(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  dispose(): void {
    this.cleanup();
    this.setState({ view: null });
  }

  private renderFollowing(children: ReactNode, view: FollowingSidebarView): ReactNode {
    if (Array.isArray(children)) return children.map((child) => this.renderFollowing(child, view));
    if (!isValidElement<Record<string, unknown>>(children)) return children;
    if (children.type !== this.props.containerType)
      return 'children' in children.props
        ? replaceNativeSidebarChildren(children, this.renderFollowing(children.props.children as ReactNode, view))
        : children;

    const items = nativeSidebarChildren(children.props.children);
    const rows = items.filter((item) => typeof item.props.slug === 'string');
    const heading = items.find((item) => 'Icon' in item.props && typeof item.props.children === 'string');
    const extras = items.filter((item) => item !== heading && typeof item.props.slug !== 'string');
    const channels = view.channels.filter((channel) => !view.pinned.has(channel.channelSlug.toLowerCase()));
    const online = channels.filter((channel) => channel.isLive);
    const offline = channels.filter((channel) => !channel.isLive);
    const liveTemplate = rows.find((row) => typeof row.props.viewerCount === 'number');
    const selected = view.tabs ? (view.tab === 'offline' ? offline : online) : channels;
    const limit = this.props.rowLimit;
    const template = this.props.template;
    const canRender = view.complete && template !== null;
    const sorted = view.sort ? sortFollowingChannels(selected, view.ascending) : selected;
    const visible = canRender
      ? sorted
          .slice(0, limit)
          .map((channel) => (
            <NativeFollowingChannel
              key={channel.channelSlug}
              sectionName="following"
              channel={channel}
              liveTemplate={liveTemplate}
              linkTemplate={channel.isLive ? template : (this.props.offlineTemplate ?? template)}
            />
          ))
      : rows.filter((row) => !view.tabs || (view.tab === 'online') === (typeof row.props.viewerCount === 'number'));
    const controls =
      view.tabs || view.sort ? (
        <div key="zenx-controls" data-zenx-following-control="" className="zenx-sidebar-following-controls">
          {view.tabs ? (
            <NativeSidebarTabs
              selected={view.tab}
              online={view.complete ? online.length : null}
              offline={view.complete ? offline.length : null}
              onSelect={this.props.onSelectTab}
            />
          ) : null}
          {view.sort && (!view.tabs || view.tab === 'online') ? (
            <NativeSidebarSortButton ascending={view.ascending} onToggle={this.props.onToggleSort} />
          ) : null}
        </div>
      ) : null;
    const container = { ...children, props: { ...children.props, zenxFollowingChannels: view.channels } };
    return replaceNativeSidebarChildren(container, [
      heading,
      controls,
      visible,
      !view.complete && (view.error || (view.tabs && view.tab === 'offline')) ? (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          {view.error ? (
            <button type="button" onClick={this.props.onRetry}>
              Could not load all channels. Retry
            </button>
          ) : (
            'Loading offline channels…'
          )}
        </span>
      ) : view.complete && !visible.length ? (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          No {view.tabs && view.tab === 'offline' ? 'offline' : 'online'} channels.
        </span>
      ) : null,
      extras,
    ]);
  }

  render(): ReactNode {
    const { view, expanded } = this.state;
    if (!view || !expanded || this.props.followingSearchActive) return this.props.children;
    const count = view.channels.filter(
      (channel) =>
        !view.pinned.has(channel.channelSlug.toLowerCase()) &&
        (!view.tabs || channel.isLive === (view.tab === 'online')),
    ).length;
    return filterPagination(
      this.renderFollowing(this.props.children, view),
      (view.complete || !view.tabs || view.tab === 'online') && (!view.complete || count > this.props.rowLimit),
      this.props.rowLimit > 5,
    );
  }
}
