import { Component, isValidElement } from 'react';
import type { ReactNode } from 'react';
import {
  hasNativeSidebarRow,
  mergeNativeSidebarRows,
  nativeSidebarChildren,
  replaceNativeSidebarChildren,
} from '~/modules/layout/sidebars/nativeSidebar';
import type { NativeSidebar, NativeSidebarRows } from '~/modules/layout/sidebars/nativeSidebar';
import { NativeSidebarChannelRow } from '~/modules/layout/sidebars/components/NativeSidebarChannelRow';
import { NativeSidebarFavorites } from '~/modules/layout/sidebars/sidebar-favorites/components/NativeSidebarFavorites';
import type { SidebarFavoritesView } from '~/modules/layout/sidebars/sidebar-favorites/components/NativeSidebarFavorites';
import { NativeSidebarTabs } from '~/modules/layout/sidebars/sidebar-following-tools/components/NativeSidebarTabs';
import type { SidebarTab } from '~/modules/layout/sidebars/sidebar-following-tools/components/NativeSidebarTabs';
import { NativeSidebarSortButton } from '~/modules/layout/sidebars/sidebar-following-tools/components/NativeSidebarSortButton';
import { matchesFollowedChannel } from '~/modules/layout/sidebars/sidebar-following-tools/followedChannelSearch';
import { sortFollowingChannels } from '~/modules/layout/sidebars/sidebar-following-tools/sortFollowingChannels';
import type { NativeFollowingSnapshot } from '~/modules/layout/sidebars/sidebar-following-tools/nativeFollowingQuery';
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

interface NativeSidebarViewProps {
  children: ReactNode;
  containerType: unknown;
  initialView: SidebarView | null;
  initialLimit: number;
  restoreRowLimit: () => void;
  onSelectTab: (tab: SidebarTab) => void;
  onToggleSort: () => void;
  onRetry: () => void;
  onSetLimit: (limit: number) => void;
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

function isSidebarViewReady(view: SidebarView, templates: NativeSidebarRows, visible: FollowedChannel[]): boolean {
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
export class NativeSidebarView extends Component<
  NativeSidebarViewProps,
  {
    view: SidebarView | null;
    limit: number;
    manualLimit: boolean;
  }
> {
  state = { view: this.props.initialView, limit: this.props.initialLimit, manualLimit: false };
  private templates: NativeSidebarRows = { online: null, offline: null, link: null };

  componentDidMount(): void {
    this.props.restoreRowLimit();
    this.synchronizeLimit();
  }
  componentDidUpdate(): void {
    this.synchronizeLimit();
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

  private synchronizeLimit(): void {
    const view = this.state.view;
    if (!view?.complete || !view.autoExpand || this.state.manualLimit) return;
    const { sorted } = buildFollowingModel(view);
    this.props.onSetLimit(Math.max(5, sorted.length));
  }

  private pagination(children: ReactNode, count: number, limit: number, custom: boolean): ReactNode {
    if (Array.isArray(children)) return children.map((child) => this.pagination(child, count, limit, custom));
    if (!isValidElement<Record<string, unknown>>(children)) return children;
    const id = children.props['data-testid'];
    if (id === 'sidebar-show-more-following' || id === 'sidebar-show-less-following') {
      if (this.state.view?.searchQuery) return null;
      if (custom) {
        const more = id === 'sidebar-show-more-following';
        if (more ? count <= limit : limit <= 5) return null;
        return {
          ...children,
          props: {
            ...children.props,
            onClick: () => {
              const next = more ? limit + 5 : Math.max(5, limit - 5);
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
          this.pagination(children.props.children as ReactNode, count, limit, custom),
        )
      : children;
  }

  private following(
    children: ReactNode,
    view: SidebarView,
    model: FollowingModel,
    limit: number,
    custom: boolean,
  ): ReactNode {
    if (Array.isArray(children)) return children.map((child) => this.following(child, view, model, limit, custom));
    if (!isValidElement<Record<string, unknown>>(children)) return children;
    if (children.type !== this.props.containerType)
      return 'children' in children.props
        ? replaceNativeSidebarChildren(
            children,
            this.following(children.props.children as ReactNode, view, model, limit, custom),
          )
        : children;

    const items = nativeSidebarChildren(children.props.children);
    const heading = items.find((item) => 'Icon' in item.props && typeof item.props.children === 'string');
    if (!heading) return children;
    const onlineRow = items.find((item) => typeof item.props.viewerCount === 'number') ?? null;
    const offlineRow = items.find((item) => item.props.gaEvent === 'click_sidebar_offline_channel') ?? null;
    this.templates = mergeNativeSidebarRows(this.templates, view.template?.rows);
    this.templates = mergeNativeSidebarRows(this.templates, { online: onlineRow, offline: offlineRow });

    const searching = Boolean(view.searchQuery);
    if (!custom)
      return replaceNativeSidebarChildren(children, [
        <span key="ready" hidden data-zenx-sidebar-view-ready="" />,
        ...items,
      ]);

    const visibleChannels = model.sorted.slice(0, limit);
    const ready = isSidebarViewReady(view, this.templates, visibleChannels);
    const visible = visibleChannels.map((channel) => (
      <NativeSidebarChannelRow
        key={channel.channelSlug}
        sectionName="following"
        channel={channel}
        templates={this.templates}
      />
    ));
    const searchLoading = searching && !view.complete && !view.error;
    return replaceNativeSidebarChildren(children, [
      ready ? <span key="ready" hidden data-zenx-sidebar-view-ready="" /> : null,
      view.favorites ? (
        <NativeSidebarFavorites key="favorites" heading={heading} templates={this.templates} view={view.favorites} />
      ) : null,
      heading,
      view.expanded && !searching && (view.tabs || view.sort) ? (
        <div
          key="controls"
          data-zenx-following-control=""
          className="zenx-sidebar-following-controls"
          aria-busy={!ready}
        >
          {model.tabsVisible ? (
            <NativeSidebarTabs
              selected={view.tab}
              online={view.complete ? model.online.length : null}
              offline={view.complete ? model.offline.length : null}
              onSelect={this.props.onSelectTab}
            />
          ) : null}
          {view.sort && (!model.tabsVisible || view.tab === 'online') ? (
            <NativeSidebarSortButton ascending={view.ascending} onToggle={this.props.onToggleSort} />
          ) : null}
        </div>
      ) : null,
      searchLoading ? null : visible,
      searchLoading ? (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          Loading followed channels...
        </span>
      ) : view.error ? (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          <button type="button" onClick={this.props.onRetry}>
            Could not load all channels. Retry
          </button>
        </span>
      ) : searching && !visible.length ? (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          No followed channels found.
        </span>
      ) : ready && !visible.length && !searching ? (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          No {model.tabsVisible && view.tab === 'offline' ? 'offline' : 'online'} channels.
        </span>
      ) : null,
    ]);
  }

  render(): ReactNode {
    const { view } = this.state;
    if (!view) return this.props.children;
    const searching = Boolean(view.searchQuery);
    const custom = view.tabs || view.sort || Boolean(view.favorites) || view.autoExpand || searching;
    const model = buildFollowingModel(view);
    const limit = searching ? model.sorted.length : this.resolveLimit(view, model.sorted.length);
    return this.pagination(
      this.following(this.props.children, view, model, limit, custom),
      model.sorted.length,
      limit,
      custom,
    );
  }
}
