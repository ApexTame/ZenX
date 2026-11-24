import { useRef } from 'react';
import { ModLogRow } from '~/modules/chat/mod-logger/components/ModLogRow';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import ResetIcon from '~/assets/Icons/ActionIcons/ResetIcon';
import { Tooltip } from '~/UI/Tooltip';
import type { EmoteMap } from '~/types/emotes';
import type { ModerationLogEntry, ModerationLogTab } from '~/modules/chat/mod-logger/modLogEntries';

interface ModLogPanelProps {
  id: string;
  tab: ModerationLogTab;
  open: boolean;
  entries: readonly ModerationLogEntry[];
  total: number;
  emotes: EmoteMap;
  query: string;
  onQueryChange: (value: string) => void;
  onClear: () => void;
  onClose: () => void;
}

const titles: Record<ModerationLogTab, string> = {
  all: 'All actions',
  deleted: 'Deleted messages',
  sanctions: 'Timeouts & bans',
};

const emptyMessages: Record<ModerationLogTab, string> = {
  all: 'No moderation actions yet',
  deleted: 'No deleted messages yet',
  sanctions: 'No timeouts or bans yet',
};

export function ModLogPanel({
  id,
  tab,
  open,
  entries,
  total,
  emotes,
  query,
  onQueryChange,
  onClear,
  onClose,
}: ModLogPanelProps): React.JSX.Element {
  const searchInput = useRef<HTMLInputElement>(null);
  return (
    <div id={id} className="zenx-mod-logger-drawer" data-open={open || undefined} aria-hidden={!open} inert={!open}>
      <div className="zenx-mod-logger-clip">
        <div className="zenx-mod-logger-panel" role="region" aria-labelledby={`${id}-title`}>
          <div className="zenx-mod-logger-header">
            <span id={`${id}-title`}>{titles[tab]}</span>
            <div className="zenx-mod-logger-tools">
              <Tooltip content="Clear recorded history" placement="bottom">
                <button
                  type="button"
                  aria-label="Clear recorded history"
                  disabled={!total}
                  onClick={() => {
                    onClear();
                    searchInput.current?.focus();
                  }}
                >
                  <ResetIcon />
                </button>
              </Tooltip>
              <button type="button" aria-label="Close moderation logs" onClick={onClose}>
                <CloseIcon />
              </button>
            </div>
          </div>
          <div className="zenx-mod-logger-search">
            <SearchIcon aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              aria-label="Search moderation logs"
              placeholder="Search users or messages"
              value={query}
              maxLength={200}
              onChange={(event) => onQueryChange(event.currentTarget.value)}
            />
          </div>
          <div key={tab} className="zenx-mod-logger-list" role="list" aria-label={titles[tab]}>
            {open &&
              (entries.length ? (
                entries.map((entry) => <ModLogRow key={entry.id} entry={entry} emotes={emotes} />)
              ) : (
                <div className="zenx-mod-logger-empty">
                  <span>{query.trim() ? 'No matching actions' : emptyMessages[tab]}</span>
                  <span>
                    {query.trim() ? 'Try another user or message.' : 'New actions will appear here as they happen.'}
                  </span>
                </div>
              ))}
          </div>
          <div className="zenx-mod-logger-footer">
            <span>
              {entries.length} of {total} recorded
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
