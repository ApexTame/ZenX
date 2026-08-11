import { Clock3, Gavel, Trash2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import XIcon from '~/assets/Icons/global/XIcon';
import type { ModerationLogCollections, ModerationLogEntry, ModerationLogTab } from '~/common/moderation';

interface PanelPosition {
  bottom: number;
  left: number;
  width: number;
}

interface ModLogPanelProps {
  activeTab: ModerationLogTab;
  logs: ModerationLogCollections;
  open: boolean;
  position: PanelPosition;
  onClose: () => void;
  onTabChange: (tab: ModerationLogTab) => void;
}

const tabs: Array<{ id: ModerationLogTab; label: string }> = [
  { id: 'deleted', label: 'Deleted' },
  { id: 'timeouts', label: 'Timeouts' },
  { id: 'bans', label: 'Bans' },
];

const icons: Record<ModerationLogTab, LucideIcon> = {
  deleted: Trash2,
  timeouts: Clock3,
  bans: Gavel,
};

function formatLogTime(value?: string): string {
  if (!value) return '';
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(timestamp);
}

function ModLogRow({ entry, tab }: { entry: ModerationLogEntry; tab: ModerationLogTab }): React.JSX.Element {
  const Icon = icons[tab];
  const timestamp = formatLogTime(entry.createdAt);

  return (
    <div className={`zenx-mod-log-row ${tab}`}>
      <span className="zenx-mod-log-icon">
        <Icon />
      </span>
      <div className="zenx-mod-log-content">
        <div className="zenx-mod-log-heading">
          <span className="zenx-mod-log-username">{entry.username}</span>
          {timestamp && <span>{timestamp}</span>}
        </div>
        <p>{entry.detail}</p>
      </div>
    </div>
  );
}

export function ModLogPanel({
  activeTab,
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
            <Gavel />
            Moderation Logger
          </span>
          <button aria-label="moderation logger" onClick={onClose} tabIndex={open ? 0 : -1}>
            <XIcon />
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
            entries.map((entry) => <ModLogRow key={entry.id} entry={entry} tab={activeTab} />)
          ) : (
            <div className="zenx-mod-logs-empty">No {activeTab} recorded in this chat session.</div>
          )}
        </div>
      </div>
    </div>
  );
}
