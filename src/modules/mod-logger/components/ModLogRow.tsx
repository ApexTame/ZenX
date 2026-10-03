import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import type { EmoteMap } from '~/types/emotes';
import type { ModerationLogEntry } from '~/modules/mod-logger/modLogEntries';

const logTimeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function formatLogTime(value?: string): string {
  if (!value) return '';
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';
  return logTimeFormat.format(timestamp);
}

export function ModLogRow({
  entry,
  emotes,
  isMessage,
}: {
  entry: ModerationLogEntry;
  emotes: EmoteMap;
  isMessage: boolean;
}): React.JSX.Element {
  const timestamp = formatLogTime(entry.createdAt);

  return (
    <div className="zenx-mod-log-row">
      <div className="zenx-mod-log-content">
        <div className="zenx-mod-log-heading">
          <span className="zenx-mod-log-username">{entry.username}</span>
          {timestamp && <span className="zenx-mod-log-time">{timestamp}</span>}
        </div>
        <p>{isMessage ? <MessageTokens content={entry.detail} emotes={emotes} /> : entry.detail}</p>
      </div>
    </div>
  );
}
