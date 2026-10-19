import type { KeyboardEvent } from 'react';

export type SidebarTab = 'online' | 'offline';

interface NativeSidebarTabsProps {
  selected: SidebarTab;
  online: number | null;
  offline: number | null;
  onSelect: (tab: SidebarTab) => void;
}

function NativeSidebarTab({
  tab,
  label,
  count,
  selected,
  onSelect,
}: {
  tab: SidebarTab;
  label: string;
  count: number | null;
  selected: SidebarTab;
  onSelect: (tab: SidebarTab) => void;
}): React.JSX.Element {
  const keydown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next =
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
      onKeyDown={keydown}
    >
      <span>{label}</span>
      <span className="zenx-sidebar-tab-count">{count ?? '–'}</span>
    </button>
  );
}

export function NativeSidebarTabs({ selected, online, offline, onSelect }: NativeSidebarTabsProps): React.JSX.Element {
  return (
    <div className="zenx-sidebar-tabs" role="tablist" aria-label="Followed channels">
      <NativeSidebarTab tab="online" label="Online" count={online} selected={selected} onSelect={onSelect} />
      <NativeSidebarTab tab="offline" label="Offline" count={offline} selected={selected} onSelect={onSelect} />
    </div>
  );
}
