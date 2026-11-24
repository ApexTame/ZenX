import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import LeaderboardIcon from '~/assets/Icons/ModuleIcons/LeaderboardIcon';
import ProfileIcon from '~/assets/Icons/ModuleIcons/ProfileIcon';
import type { SearchTab } from '~/modules/chat/chat-search/core/searchTypes';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchSidebarProps {
  tab: SearchTab;
  canExport: boolean;
  onTabChange: (tab: SearchTab) => void;
  onExport: () => void;
}

const tabs = [
  { id: 'search', label: 'Search messages', ariaLabel: 'Search messages', Icon: SearchIcon },
  { id: 'users', label: 'User lookup', ariaLabel: 'Search channel users', Icon: ProfileIcon },
  { id: 'stats', label: 'Chat stats', ariaLabel: 'Chat search stats', Icon: LeaderboardIcon },
] as const;

export function ChatSearchSidebar({
  tab,
  canExport,
  onTabChange,
  onExport,
}: ChatSearchSidebarProps): React.JSX.Element {
  return (
    <div className="zenx-search-sidebar">
      {tabs.map(({ id, label, ariaLabel, Icon }) => (
        <Tooltip key={id} content={label}>
          <button
            type="button"
            data-active={tab === id || undefined}
            aria-label={ariaLabel}
            aria-pressed={tab === id}
            onClick={() => onTabChange(id)}
          >
            <Icon aria-hidden="true" />
          </button>
        </Tooltip>
      ))}
      <div className="spacer" aria-hidden="true" />
      <Tooltip content="Export matching messages as JSON">
        <button type="button" aria-label="Export search results as JSON" disabled={!canExport} onClick={onExport}>
          <DownloadIcon aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );
}
