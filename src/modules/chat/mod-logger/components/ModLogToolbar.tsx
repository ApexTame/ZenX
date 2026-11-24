import type { ComponentType, KeyboardEvent } from 'react';
import ModerationLogsIcon from '~/assets/Icons/ChatIcons/ModerationLogsIcon';
import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import BanIcon from '~/assets/Icons/ActionIcons/BanIcon';
import { Tooltip } from '~/UI/Tooltip';
import type { IconProps } from '~/types/icons';
import type { ModerationLogTab } from '~/modules/chat/mod-logger/modLogEntries';

interface ModLogToolbarProps {
  tab: ModerationLogTab | null;
  counts: Record<ModerationLogTab, number>;
  panelId: string;
  onSelect: (tab: ModerationLogTab, button: HTMLButtonElement) => void;
}

const tabs: Array<{ id: ModerationLogTab; label: string; Icon: ComponentType<IconProps> }> = [
  { id: 'all', label: 'All actions', Icon: ModerationLogsIcon },
  { id: 'deleted', label: 'Deleted messages', Icon: DeleteIcon },
  { id: 'sanctions', label: 'Timeouts & bans', Icon: BanIcon },
];

function ModLogTab({
  id,
  label,
  Icon,
  count,
  active,
  panelId,
  onSelect,
}: {
  id: ModerationLogTab;
  label: string;
  Icon: ComponentType<IconProps>;
  count: number;
  active: boolean;
  panelId: string;
  onSelect: ModLogToolbarProps['onSelect'];
}): React.JSX.Element {
  return (
    <Tooltip content={label} placement="bottom">
      <button
        type="button"
        className="zenx-mod-logger-tab"
        data-tab={id}
        aria-label={label}
        aria-expanded={active}
        aria-controls={panelId}
        onClick={(event) => onSelect(id, event.currentTarget)}
      >
        <Icon aria-hidden="true" />
        {count > 0 && <span className="zenx-mod-logger-count">{count}</span>}
      </button>
    </Tooltip>
  );
}

function moveFocus(event: KeyboardEvent<HTMLDivElement>): void {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
  const current = buttons.indexOf(event.target as HTMLButtonElement);
  if (current < 0) return;
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? buttons.length - 1
        : (current + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
  event.preventDefault();
  buttons[next]?.focus();
}

export function ModLogToolbar({ tab, counts, panelId, onSelect }: ModLogToolbarProps): React.JSX.Element {
  return (
    <div className="zenx-mod-logger-toolbar" role="toolbar" aria-label="Moderation logs" onKeyDown={moveFocus}>
      {tabs.map(({ id, label, Icon }) => (
        <ModLogTab
          key={id}
          id={id}
          label={label}
          Icon={Icon}
          count={counts[id]}
          active={tab === id}
          panelId={panelId}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
