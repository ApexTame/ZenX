import { ModLogRow } from '~/modules/mod-logger/components/ModLogRow';
import type { ModLogPosition } from '~/modules/mod-logger/useModLogger';
import ModerationLogsIcon from '~/assets/Icons/ChatIcons/ModerationLogsIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import type { EmoteMap } from '~/types/emotes';
import type { ModerationLogCollections, ModerationLogTab } from '~/modules/mod-logger/modLogEntries';

interface ModLogPanelProps {
  activeTab: ModerationLogTab;
  emotes: EmoteMap;
  logs: ModerationLogCollections;
  open: boolean;
  position: ModLogPosition;
  onClose: () => void;
  onTabChange: (tab: ModerationLogTab) => void;
}

const tabs: Array<{ id: ModerationLogTab; label: string }> = [
  { id: 'deleted', label: 'Deleted' },
  { id: 'timeouts', label: 'Timeouts' },
  { id: 'bans', label: 'Bans' },
];

export function ModLogPanel({
  activeTab,
  emotes,
  logs,
  open,
  position,
  onClose,
  onTabChange,
}: ModLogPanelProps): React.JSX.Element {
  const entries = logs[activeTab];

  return (
    <div className={`zenx-mod-logs-container${open ? ' open' : ''}`} style={position} aria-hidden={!open} inert={!open}>
      <div className="zenx-mod-logs-panel" aria-label="Moderation logger">
        <div className="zenx-mod-logs-header">
          <span className="zenx-mod-logs-title">
            <ModerationLogsIcon />
            Moderation Logger
          </span>
          <button aria-label="moderation logger" onClick={onClose} tabIndex={open ? 0 : -1}>
            <CloseIcon />
          </button>
        </div>
        <div className="zenx-mod-logs-tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={activeTab === tab.id ? 'active' : undefined}
              aria-pressed={activeTab === tab.id}
              onClick={() => onTabChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="zenx-mod-logs-list">
          {entries.length ? (
            entries.map((entry) => (
              <ModLogRow key={entry.id} entry={entry} emotes={emotes} isMessage={activeTab === 'deleted'} />
            ))
          ) : (
            <div className="zenx-mod-logs-empty">No {activeTab} recorded in this chat session.</div>
          )}
        </div>
      </div>
    </div>
  );
}
