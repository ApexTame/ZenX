import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import CaptionsIcon from '~/assets/Icons/ModuleIcons/CaptionsIcon';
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
  { id: 'transcript', label: 'VOD transcript', ariaLabel: 'Search spoken VOD transcript', Icon: CaptionsIcon },
  { id: 'users', label: 'User lookup', ariaLabel: 'Search channel users', Icon: ProfileIcon },
  { id: 'stats', label: 'Chat stats', ariaLabel: 'Chat search stats', Icon: LeaderboardIcon },
] as const;

export function ChatSearchSidebar({
  tab,
  canExport,
  onTabChange,
  onExport,
}: ChatSearchSidebarProps): React.JSX.Element {
  const exportLabel = tab === 'transcript' ? 'Export transcript as text' : 'Export matching messages as JSON';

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
      <Tooltip content={exportLabel}>
        <button type="button" aria-label={exportLabel} disabled={!canExport} onClick={onExport}>
          <DownloadIcon aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );
}
