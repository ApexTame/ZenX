import { Component, isValidElement } from 'react';
import type { ReactNode } from 'react';
import ArrowDownUpIcon from '~/assets/Icons/ControlIcons/ArrowDownUpIcon';
import { nativeSidebarChildren, replaceNativeSidebarChildren } from '~/modules/sidebars/nativeSidebar';

interface NativeBetterSidebarProps {
  children: ReactNode;
  containerType: unknown;
  initialExpanded: boolean;
  restoreRowLimit: () => void;
}

// Kick renders this class with its own React instance; do not add ZenX hooks here.
export class NativeBetterSidebar extends Component<
  NativeBetterSidebarProps,
  { active: boolean; expanded: boolean; ascending: boolean }
> {
  state = { active: true, expanded: this.props.initialExpanded, ascending: false };
  private root: HTMLDivElement | null = null;
  private resize: ResizeObserver | null = null;

  componentDidMount(): void {
    this.props.restoreRowLimit();
    this.resize = new ResizeObserver(() => {
      const expanded = Boolean(this.root && this.root.getBoundingClientRect().width >= 100);
      if (expanded !== this.state.expanded) this.setState({ expanded });
    });
    if (this.root) this.resize.observe(this.root);
  }

  componentWillUnmount(): void {
    this.cleanup();
    this.props.restoreRowLimit();
  }

  private cleanup(): void {
    this.resize?.disconnect();
    this.resize = null;
  }

  dispose(): void {
    this.cleanup();
    this.setState({ active: false });
  }

  private renderFollowing(children: ReactNode): ReactNode {
    if (Array.isArray(children)) return children.map((child) => this.renderFollowing(child));
    if (!isValidElement<Record<string, unknown>>(children)) return children;
    if (children.type !== this.props.containerType)
      return 'children' in children.props
        ? replaceNativeSidebarChildren(children, this.renderFollowing(children.props.children as ReactNode))
        : children;

    const items = nativeSidebarChildren(children.props.children);
    const rows = items.filter((item) => typeof item.props.slug === 'string');
    const { ascending } = this.state;
    const sorted = rows.toSorted((first, second) => {
      const firstLive = typeof first.props.viewerCount === 'number';
      const secondLive = typeof second.props.viewerCount === 'number';
      if (firstLive !== secondLive) return Number(secondLive) - Number(firstLive);
      if (!firstLive) return 0;
      const difference = Number(first.props.viewerCount) - Number(second.props.viewerCount);
      return (
        (ascending ? difference : -difference) || String(first.props.slug).localeCompare(String(second.props.slug))
      );
    });
    const heading = items.find((item) => 'Icon' in item.props && typeof item.props.children === 'string');
    const extras = items.filter((item) => item !== heading && typeof item.props.slug !== 'string');

    return replaceNativeSidebarChildren(children, [
      heading,
      <div key="controls" className="zenx-better-sidebar-controls">
        <button
          className="zenx-better-sidebar-sort"
          title={`Sort viewers ${ascending ? 'high to low' : 'low to high'}`}
          onClick={() => this.setState({ ascending: !ascending })}
        >
          <span>Viewers ({ascending ? 'low to high' : 'high to low'})</span>
          <ArrowDownUpIcon aria-hidden="true" />
        </button>
      </div>,
      sorted,
      extras,
    ]);
  }

  render(): ReactNode {
    return (
      <div
        ref={(element) => {
          this.root = element;
        }}
        className={`zenx-better-sidebar${this.state.active && this.state.expanded ? ' expanded' : ''}`}
      >
        {this.state.active && this.state.expanded ? this.renderFollowing(this.props.children) : this.props.children}
      </div>
    );
  }
}
