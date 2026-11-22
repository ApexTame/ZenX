import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import type { EmoteMap } from '~/types/emotes';
import type { SearchResults } from '~/modules/chat/chat-search/chatSearchIndex';

interface ChatSearchStatsProps {
  results: SearchResults;
  emotes: EmoteMap;
  onSelect: (field: 'username' | 'emote', name: string) => void;
}

export function ChatSearchStats({ results, emotes, onSelect }: ChatSearchStatsProps): React.JSX.Element {
  const lists = [
    { title: 'Top chatters', values: results.users, field: 'username' },
    { title: 'Top emotes', values: results.emotes, field: 'emote' },
  ] as const;

  return (
    <div className="zenx-chat-search-stats">
      {lists.map(({ title, values, field }) => (
        <div key={title}>
          <div className="zenx-chat-search-stats-title">
            {title}
            <span>All indexed chat</span>
          </div>
          {values.map(([name, count], index) => (
            <button key={name} onClick={() => onSelect(field, name)}>
              <span className="zenx-chat-search-muted">{index + 1}</span>
              <span>{field === 'emote' ? <MessageTokens content={name} emotes={emotes} /> : name}</span>
              <span>{count.toLocaleString()}</span>
            </button>
          ))}
          {!values.length && <span className="zenx-chat-search-muted">No data yet.</span>}
        </div>
      ))}
    </div>
  );
}
