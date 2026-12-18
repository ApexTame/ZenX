import { Component, isValidElement } from 'react';
import type { ReactNode } from 'react';
import {
  hasNativeSidebarRow,
  isSidebarViewerCountProp,
  mergeNativeSidebarRows,
  nativeSidebarChildren,
  replaceNativeSidebarChildren,
} from '~/modules/layout/sidebars/core/kickSidebar';
import type {
  NativeFollowingSnapshot,
  NativeSidebar,
  NativeSidebarElement,
  NativeSidebarRows,
} from '~/modules/layout/sidebars/core/kickSidebar';
import { matchesFollowedChannel, sortFollowingChannels } from '~/modules/layout/sidebars/core/sidebarChannels';
import type { SidebarFavoritesView, SidebarTab } from '~/modules/layout/sidebars/core/sidebarTypes';
import { NativeChannelRow } from '~/modules/layout/sidebars/components/NativeChannelRow';
import { NativeFavoritesSection } from '~/modules/layout/sidebars/components/NativeFavoritesSection';
import { NativeFollowingControls } from '~/modules/layout/sidebars/components/NativeFollowingControls';
import type { FollowedChannel } from '~/types/channel';

export interface SidebarView extends NativeFollowingSnapshot {
  template: NativeSidebar | null;
  expanded: boolean;
  tabs: boolean;
  sort: boolean;
  autoExpand: boolean;
  searchQuery: string;
  tab: SidebarTab;
  ascending: boolean;
  favorites: SidebarFavoritesView | null;
  retry: () => void;
}

interface NativeFollowingViewProps {
  children: ReactNode;
  sectionType: unknown;
  container: NativeSidebarElement;
  heading: NativeSidebarElement;
  body: NativeSidebarElement | null;
  trailing: NativeSidebarElement[];
  initialView: SidebarView | null;
  initialLimit: number;
  restoreRowLimit: () => void;
  onSelectTab: (tab: SidebarTab) => void;
  onToggleSort: () => void;
  onToggleGroup: (groupId: string) => void;
  onRetry: () => void;
  onSetLimit: (limit: number) => void;
}

interface NativeFollowingViewState {
  view: SidebarView | null;
  limit: number;
  manualLimit: boolean;
}

interface FollowingModel {
  tabsVisible: boolean;
  online: FollowedChannel[];
  offline: FollowedChannel[];
  sorted: FollowedChannel[];
}

function buildFollowingModel(view: SidebarView): FollowingModel {
  const pinned = new Set(view.favorites?.settings.channels.map(({ slug }) => slug));
  const channels = view.channels.filter((channel) => !pinned.has(channel.channelSlug));
  if (view.searchQuery) {
    const matched = channels.filter((channel) =>
      matchesFollowedChannel(channel.username, channel.channelSlug, view.searchQuery),
    );
    return { tabsVisible: false, online: [], offline: [], sorted: matched };
  }

  const online = channels.filter((channel) => channel.isLive);
  const offline = channels.filter((channel) => !channel.isLive);
  const tabsVisible = view.tabs && view.expanded;
  const selected = tabsVisible ? (view.tab === 'online' ? online : offline) : channels;
  const sorted = view.sort && view.expanded ? sortFollowingChannels(selected, view.ascending) : selected;
  return { tabsVisible, online, offline, sorted };
}

function isViewReady(view: SidebarView, templates: NativeSidebarRows, visible: readonly FollowedChannel[]): boolean {
  const hasRowTemplate = hasNativeSidebarRow(templates);
  const followedSlugs = view.favorites ? new Set(view.channels.map((channel) => channel.channelSlug)) : null;
  const favoritesReady =
    !view.favorites ||
    view.favorites.settings.channels.every(({ slug }) => {
      const channel = view.favorites?.channels.get(slug);
      return (
        (Boolean(channel) || Boolean(view.favorites?.error)) &&
        (view.error || !followedSlugs?.has(slug) || view.detailed.has(slug)) &&
        (view.error || hasRowTemplate)
      );
    });
  if (!favoritesReady) return false;
  if (view.error) return true;
  return view.complete && visible.every((channel) => view.detailed.has(channel.channelSlug) && hasRowTemplate);
}

// Kick owns this tree. Keep its updates on its React instance; ZenX hooks supply the view.
export class NativeFollowingView extends Component<NativeFollowingViewProps, NativeFollowingViewState> {
  state: NativeFollowingViewState = {
    view: this.props.initialView,
    limit: this.props.initialLimit,
    manualLimit: false,
  };
  private templates: NativeSidebarRows = { online: null, offline: null, link: null };

  componentDidMount(): void {
    this.props.restoreRowLimit();
    this.syncAutoExpandLimit();
  }

  componentDidUpdate(): void {
    this.syncAutoExpandLimit();
  }

  componentWillUnmount(): void {
    this.props.restoreRowLimit();
  }

  update(view: SidebarView): void {
    this.setState((current) => ({
      view,
      manualLimit: current.view?.autoExpand === view.autoExpand && current.manualLimit,
    }));
  }

  dispose(): void {
    this.setState({ view: null });
  }

  private resolveLimit(view: SidebarView, count: number): number {
    return view.autoExpand && !this.state.manualLimit ? Math.max(5, count) : this.state.limit;
  }

  private syncAutoExpandLimit(): void {
    const view = this.state.view;
    if (!view?.complete || !view.autoExpand || this.state.manualLimit) return;
    const { sorted } = buildFollowingModel(view);
    this.props.onSetLimit(Math.max(5, sorted.length));
  }

  private renderPagination(children: ReactNode, count: number, limit: number, custom: boolean): ReactNode {
    if (Array.isArray(children)) return children.map((child) => this.renderPagination(child, count, limit, custom));
    if (!isValidElement<Record<string, unknown>>(children)) return children;

    const testId = children.props['data-testid'];
    if (testId === 'sidebar-show-more-following' || testId === 'sidebar-show-less-following') {
      if (this.state.view?.searchQuery) return null;
      if (custom) {
        const isMore = testId === 'sidebar-show-more-following';
        if (isMore ? count <= limit : limit <= 5) return null;
        return {
          ...children,
          props: {
            ...children.props,
            onClick: () => {
              const next = isMore ? limit + 5 : Math.max(5, limit - 5);
              this.props.onSetLimit(next);
              this.setState({ limit: next, manualLimit: true });
            },
          },
        };
      }
    }

    return 'children' in children.props
      ? replaceNativeSidebarChildren(
          children,
          this.renderPagination(children.props.children as ReactNode, count, limit, custom),
        )
      : children;
  }

  private renderStatus(
    view: SidebarView,
    model: FollowingModel,
    ready: boolean,
    searching: boolean,
    searchLoading: boolean,
    visibleCount: number,
  ): ReactNode {
    if (searchLoading) {
      return (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          Loading followed channels...
        </span>
      );
    }
    if (view.error) {
      return (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          <button type="button" onClick={this.props.onRetry}>
            Could not load all channels. Retry
          </button>
        </span>
      );
    }
    if (searching && !visibleCount) {
      return (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          No followed channels found.
        </span>
      );
    }
    if (ready && !visibleCount && !searching) {
      return (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          No {model.tabsVisible && view.tab === 'offline' ? 'offline' : 'online'} channels.
        </span>
      );
    }
    return null;
  }

  private renderFollowing(
    children: ReactNode,
    view: SidebarView,
    model: FollowingModel,
    limit: number,
    custom: boolean,
  ): ReactNode {
    if (Array.isArray(children)) {
      return children.map((child) => this.renderFollowing(child, view, model, limit, custom));
    }
    if (!isValidElement<Record<string, unknown>>(children)) return children;
    if (children.type !== this.props.sectionType) {
      return 'children' in children.props
        ? replaceNativeSidebarChildren(
            children,
            this.renderFollowing(children.props.children as ReactNode, view, model, limit, custom),
          )
        : children;
    }

    const items = nativeSidebarChildren(children.props.children);
    const isDirectContainer = children.type === this.props.container.type;
    const heading =
      (isDirectContainer
        ? items.find((item) => 'Icon' in item.props && typeof item.props.children === 'string')
        : null) ?? this.props.heading;

    const onlineRow = items.find((item) => isSidebarViewerCountProp(item.props.viewerCount)) ?? null;
    const offlineRow = items.find((item) => item.props.gaEvent === 'click_sidebar_offline_channel') ?? null;
    this.templates = mergeNativeSidebarRows(this.templates, view.template?.rows);
    this.templates = mergeNativeSidebarRows(this.templates, { online: onlineRow, offline: offlineRow });

    if (!custom) {
      return isDirectContainer
        ? replaceNativeSidebarChildren(children, [
            <span key="ready" hidden data-zenx-sidebar-view-ready="" />,
            ...items,
          ])
        : [<span key="ready" hidden data-zenx-sidebar-view-ready="" />, children];
    }

    const searching = Boolean(view.searchQuery);
    const visibleChannels = model.sorted.slice(0, limit);
    const ready = isViewReady(view, this.templates, visibleChannels);
    const visibleRows = visibleChannels.map((channel) => (
      <NativeChannelRow
        key={channel.channelSlug}
        sectionName="following"
        channel={channel}
        templates={this.templates}
      />
    ));
    const searchLoading = searching && !view.complete && !view.error;
    const showControls = view.expanded && !searching && (view.tabs || view.sort);
    const statusNode = this.renderStatus(view, model, ready, searching, searchLoading, visibleRows.length);
    const rawFollowingContent = [searchLoading ? null : visibleRows, statusNode];
    // Preserve Kick's "next" resizable scrollable Following viewport unless Auto Expand or search is active.
    const viewportWrapper =
      !isDirectContainer &&
      !view.autoExpand &&
      !searching &&
      items.length === 1 &&
      items[0] &&
      typeof items[0].type === 'function' &&
      !isSidebarViewerCountProp(items[0].props.viewerCount) &&
      items[0].props.gaEvent !== 'click_sidebar_offline_channel'
        ? items[0]
        : null;
    const followingContent = viewportWrapper
      ? replaceNativeSidebarChildren({ ...viewportWrapper, key: 'following-viewport' }, rawFollowingContent)
      : rawFollowingContent;
    const targetContainer = isDirectContainer ? children : this.props.container;

    return replaceNativeSidebarChildren(
      children.key !== null ? { ...targetContainer, key: children.key } : targetContainer,
      [
        ready ? <span key="ready" hidden data-zenx-sidebar-view-ready="" /> : null,
        view.favorites ? (
          <NativeFavoritesSection
            key="favorites"
            heading={heading}
            body={this.props.body}
            templates={this.templates}
            view={view.favorites}
            onToggleGroup={this.props.onToggleGroup}
          />
        ) : null,
        heading,
        showControls ? (
          <NativeFollowingControls
            key="controls"
            ready={ready}
            tabsVisible={model.tabsVisible}
            showSort={view.sort && (!model.tabsVisible || view.tab === 'online')}
            selectedTab={view.tab}
            onlineCount={view.complete ? model.online.length : null}
            offlineCount={view.complete ? model.offline.length : null}
            ascending={view.ascending}
            onSelectTab={this.props.onSelectTab}
            onToggleSort={this.props.onToggleSort}
          />
        ) : null,
        this.props.body
          ? replaceNativeSidebarChildren({ ...this.props.body, key: 'following-body' }, followingContent)
          : followingContent,
        ...this.props.trailing.map((item, index) => ({ ...item, key: item.key ?? `trailing-${index}` })),
      ],
    );
  }

  render(): ReactNode {
    const { view } = this.state;
    if (!view) return this.props.children;
    const searching = Boolean(view.searchQuery);
    const custom = view.tabs || view.sort || Boolean(view.favorites) || view.autoExpand || searching;
    const model = buildFollowingModel(view);
    const limit = searching ? model.sorted.length : this.resolveLimit(view, model.sorted.length);
    return this.renderPagination(
      this.renderFollowing(this.props.children, view, model, limit, custom),
      model.sorted.length,
      limit,
      custom,
    );
  }
}
