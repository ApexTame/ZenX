import type { KeyboardEvent } from 'react';
import ArrowDownUpIcon from '~/assets/Icons/ControlIcons/ArrowDownUpIcon';
import type { SidebarTab } from '~/modules/layout/sidebars/core/sidebarTypes';

interface NativeSidebarTabProps {
  tab: SidebarTab;
  label: string;
  count: number | null;
  selected: SidebarTab;
  onSelect: (tab: SidebarTab) => void;
}

function NativeSidebarTab({ tab, label, count, selected, onSelect }: NativeSidebarTabProps): React.JSX.Element {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next: SidebarTab =
      event.key === 'Home' ? 'online' : event.key === 'End' ? 'offline' : tab === 'online' ? 'offline' : 'online';
    if (next === tab) return;
    const sibling =
      next === 'online' ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
    if (!(sibling instanceof HTMLButtonElement) || sibling.disabled) return;
    onSelect(next);
    sibling.focus();
  };

  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected === tab}
      disabled={tab === 'online' && count === 0}
      tabIndex={selected === tab ? 0 : -1}
      onClick={() => onSelect(tab)}
      onKeyDown={handleKeyDown}
    >
      <span>{label}</span>
      <span className="zenx-sidebar-tab-count">{count ?? '–'}</span>
    </button>
  );
}

interface NativeFollowingControlsProps {
  ready: boolean;
  tabsVisible: boolean;
  showSort: boolean;
  selectedTab: SidebarTab;
  onlineCount: number | null;
  offlineCount: number | null;
  ascending: boolean;
  onSelectTab: (tab: SidebarTab) => void;
  onToggleSort: () => void;
}

export function NativeFollowingControls({
  ready,
  tabsVisible,
  showSort,
  selectedTab,
  onlineCount,
  offlineCount,
  ascending,
  onSelectTab,
  onToggleSort,
}: NativeFollowingControlsProps): React.JSX.Element {
  return (
    <div data-zenx-following-control="" className="zenx-sidebar-following-controls" aria-busy={!ready}>
      {tabsVisible ? (
        <div className="zenx-sidebar-tabs" role="tablist" aria-label="Followed channels">
          <NativeSidebarTab
            tab="online"
            label="Online"
            count={onlineCount}
            selected={selectedTab}
            onSelect={onSelectTab}
          />
          <NativeSidebarTab
            tab="offline"
            label="Offline"
            count={offlineCount}
            selected={selectedTab}
            onSelect={onSelectTab}
          />
        </div>
      ) : null}
      {showSort ? (
        <button
          type="button"
          className="zenx-sidebar-viewer-sort"
          title={`Sort viewers ${ascending ? 'high to low' : 'low to high'}`}
          onClick={onToggleSort}
        >
          <span>Viewers ({ascending ? 'low to high' : 'high to low'})</span>
          <ArrowDownUpIcon aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
