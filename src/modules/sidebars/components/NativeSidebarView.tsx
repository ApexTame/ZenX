import { Component, isValidElement } from 'react';
import type { ReactNode } from 'react';
import {
  hasNativeSidebarRow,
  nativeSidebarChildren,
  replaceNativeSidebarChildren,
} from '~/modules/sidebars/nativeSidebar';
import type { NativeSidebar, NativeSidebarRows } from '~/modules/sidebars/nativeSidebar';
import { NativeSidebarChannelRow } from '~/modules/sidebars/components/NativeSidebarChannelRow';
import { NativeSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/components/NativeSidebarFavorites';
import type { SidebarFavoritesView } from '~/modules/sidebars/sidebar-favorites/components/NativeSidebarFavorites';
import { NativeSidebarTabs } from '~/modules/sidebars/sidebar-following-tools/components/NativeSidebarTabs';
import type { SidebarTab } from '~/modules/sidebars/sidebar-following-tools/components/NativeSidebarTabs';
import { NativeSidebarSortButton } from '~/modules/sidebars/sidebar-following-tools/components/NativeSidebarSortButton';
import { sortFollowingChannels } from '~/modules/sidebars/sidebar-following-tools/sortFollowingChannels';
import type { NativeFollowingSnapshot } from '~/modules/sidebars/sidebar-following-tools/nativeFollowingQuery';

export interface SidebarView extends NativeFollowingSnapshot {
  template: NativeSidebar | null;
  expanded: boolean;
  tabs: boolean;
  sort: boolean;
  autoExpand: boolean;
  searching: boolean;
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
  private templates: NativeSidebarRows = { online: null, offline: null, onlineLink: null, offlineLink: null };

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

  private synchronizeLimit(): void {
    const view = this.state.view;
    if (!view?.complete || !view.autoExpand || this.state.manualLimit) return;
    const count = view.channels.filter(
      (channel) =>
        !view.favorites?.settings.channels.some(({ slug }) => slug === channel.channelSlug) &&
        (!view.tabs || !view.expanded || channel.isLive === (view.tab === 'online')),
    ).length;
    this.props.onSetLimit(Math.max(5, count));
  }

  private pagination(children: ReactNode, count: number, limit: number, custom: boolean): ReactNode {
    if (Array.isArray(children)) return children.map((child) => this.pagination(child, count, limit, custom));
    if (!isValidElement<Record<string, unknown>>(children)) return children;
    const id = children.props['data-testid'];
    if (id === 'sidebar-show-more-following' || id === 'sidebar-show-less-following') {
      if (this.state.view?.searching) return null;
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

  private following(children: ReactNode, view: SidebarView, limit: number, custom: boolean): ReactNode {
    if (Array.isArray(children)) return children.map((child) => this.following(child, view, limit, custom));
    if (!isValidElement<Record<string, unknown>>(children)) return children;
    if (children.type !== this.props.containerType)
      return 'children' in children.props
        ? replaceNativeSidebarChildren(
            children,
            this.following(children.props.children as ReactNode, view, limit, custom),
          )
        : children;

    const items = nativeSidebarChildren(children.props.children);
    const heading = items.find((item) => 'Icon' in item.props && typeof item.props.children === 'string');
    if (!heading) return children;
    const onlineRow = items.find((item) => typeof item.props.viewerCount === 'number');
    const offlineRow = items.find((item) => item.props.gaEvent === 'click_sidebar_offline_channel');
    if (onlineRow) this.templates.online = onlineRow;
    if (offlineRow) this.templates.offline = offlineRow;
    if (view.template) {
      this.templates.onlineLink = view.template.onlineLink;
      this.templates.offlineLink = view.template.offlineLink;
    }
    if (!custom)
      return replaceNativeSidebarChildren(children, [
        <span key="ready" hidden data-zenx-sidebar-view-ready="" />,
        ...(view.searching ? [heading] : items),
      ]);

    const pinned = new Set(view.favorites?.settings.channels.map(({ slug }) => slug));
    const channels = view.channels.filter((channel) => !pinned.has(channel.channelSlug));
    const online = channels.filter((channel) => channel.isLive);
    const offline = channels.filter((channel) => !channel.isLive);
    const tabs = view.tabs && view.expanded;
    const selected = tabs ? (view.tab === 'online' ? online : offline) : channels;
    const sorted = view.sort && view.expanded ? sortFollowingChannels(selected, view.ascending) : selected;
    const favoritesReady =
      !view.favorites ||
      view.favorites.settings.channels.every(({ slug }) => {
        const channel = view.favorites?.channels.get(slug);
        return (
          (channel || view.favorites?.error) &&
          (view.error || !view.channels.some((followed) => followed.channelSlug === slug) || view.detailed.has(slug)) &&
          (view.error || hasNativeSidebarRow(this.templates, channel?.isLive === true))
        );
      });
    const ready =
      favoritesReady &&
      (view.error ||
        (view.complete &&
          sorted
            .slice(0, limit)
            .every(
              (channel) =>
                view.detailed.has(channel.channelSlug) && hasNativeSidebarRow(this.templates, channel.isLive),
            )));
    const visible = sorted
      .slice(0, limit)
      .map((channel) => (
        <NativeSidebarChannelRow
          key={channel.channelSlug}
          sectionName="following"
          channel={channel}
          templates={this.templates}
        />
      ));
    return replaceNativeSidebarChildren(children, [
      ready ? <span key="ready" hidden data-zenx-sidebar-view-ready="" /> : null,
      view.favorites ? (
        <NativeSidebarFavorites key="favorites" heading={heading} templates={this.templates} view={view.favorites} />
      ) : null,
      heading,
      view.expanded && !view.searching && (view.tabs || view.sort) ? (
        <div
          key="controls"
          data-zenx-following-control=""
          className="zenx-sidebar-following-controls"
          aria-busy={!ready}
        >
          {tabs ? (
            <NativeSidebarTabs
              selected={view.tab}
              online={view.complete ? online.length : null}
              offline={view.complete ? offline.length : null}
              onSelect={this.props.onSelectTab}
            />
          ) : null}
          {view.sort && (!tabs || view.tab === 'online') ? (
            <NativeSidebarSortButton ascending={view.ascending} onToggle={this.props.onToggleSort} />
          ) : null}
        </div>
      ) : null,
      view.searching ? null : visible,
      view.error ? (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          <button type="button" onClick={this.props.onRetry}>
            Could not load all channels. Retry
          </button>
        </span>
      ) : ready && !visible.length && !view.searching ? (
        <span key="status" data-zenx-following-control="" className="zenx-sidebar-tab-status">
          No {tabs && view.tab === 'offline' ? 'offline' : 'online'} channels.
        </span>
      ) : null,
    ]);
  }

  render(): ReactNode {
    const { view } = this.state;
    if (!view) return this.props.children;
    const custom = view.tabs || view.sort || Boolean(view.favorites) || view.autoExpand;
    const count = view.channels.filter(
      (channel) =>
        !view.favorites?.settings.channels.some(({ slug }) => slug === channel.channelSlug) &&
        (!view.tabs || !view.expanded || channel.isLive === (view.tab === 'online')),
    ).length;
    const limit = view.autoExpand && !this.state.manualLimit ? Math.max(5, count) : this.state.limit;
    return this.pagination(this.following(this.props.children, view, limit, custom), count, limit, custom);
  }
}
