import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import LeaderboardIcon from '~/assets/Icons/ModuleIcons/LeaderboardIcon';
import ProfileIcon from '~/assets/Icons/ModuleIcons/ProfileIcon';
import { Tooltip } from '~/UI/Tooltip';
import type { SearchTab } from '~/modules/chat/chat-search/useChatSearchPanel';

interface ChatSearchSidebarProps {
  tab: SearchTab;
  canExport: boolean;
  onTabChange: (tab: SearchTab) => void;
  onExport: () => void;
}

const tabs = [
  { id: 'search', label: 'Search', ariaLabel: 'Search messages', Icon: SearchIcon },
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
    <div className="zenx-chat-search-sidebar">
      {tabs.map(({ id, label, ariaLabel, Icon }) => (
        <Tooltip key={id} content={label}>
          <button
            className={tab === id ? 'active' : undefined}
            aria-label={ariaLabel}
            aria-pressed={tab === id}
            onClick={() => onTabChange(id)}
          >
            <Icon aria-hidden="true" />
          </button>
        </Tooltip>
      ))}
      <Tooltip content="Export matching messages as JSON">
        <button aria-label="Export search results as JSON" disabled={!canExport} onClick={onExport}>
          <DownloadIcon />
        </button>
      </Tooltip>
    </div>
  );
}
