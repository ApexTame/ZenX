import type { CSSProperties } from 'react';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import LeaderboardIcon from '~/assets/Icons/ModuleIcons/LeaderboardIcon';
import type { SearchResults } from '~/modules/chat/chat-search/core/searchTypes';
import type { EmoteMap } from '~/types/emotes';

interface ChatSearchStatsProps {
  results: SearchResults;
  emotes: EmoteMap;
  onSelect: (field: 'username' | 'emote', name: string) => void;
}

export function ChatSearchStats({ results, emotes, onSelect }: ChatSearchStatsProps): React.JSX.Element {
  if (!results.indexed) {
    return (
      <div className="zenx-search-empty">
        <span className="empty-icon" aria-hidden="true">
          <LeaderboardIcon />
        </span>
        <span className="empty-title">No chat stats yet</span>
        <span className="empty-description">Top chatters and emotes appear here once messages are indexed.</span>
      </div>
    );
  }

  const lists = [
    {
      title: 'Top chatters',
      subtitle: `${results.uniqueUsers.toLocaleString()} ${results.uniqueUsers === 1 ? 'chatter' : 'chatters'}`,
      values: results.users,
      field: 'username' as const,
      empty: 'No chatters yet.',
    },
    {
      title: 'Top emotes',
      subtitle: 'Click to filter messages',
      values: results.emotes,
      field: 'emote' as const,
      empty: 'No emotes used yet.',
    },
  ];

  return (
    <div className="zenx-search-stats">
      {lists.map(({ title, subtitle, values, field, empty }) => {
        const peak = values[0]?.[1] ?? 1;
        return (
          <div key={title} className="stats-card">
            <div className="stats-header">
              <span className="stats-title">{title}</span>
              <span className="stats-subtitle">{subtitle}</span>
            </div>
            {values.length ? (
              <div className="stats-list">
                {values.map(([name, count], index) => {
                  const share = `${Math.max(4, Math.round((count / peak) * 100))}%`;
                  return (
                    <button
                      key={name}
                      type="button"
                      className="stats-row"
                      style={{ '--zenx-stat-share': share } as CSSProperties}
                      onClick={() => onSelect(field, name)}
                    >
                      <span className="rank">{index + 1}</span>
                      <span className="label">
                        {field === 'emote' ? (
                          <>
                            {(emotes.has(name) || results.emoteTokens[name]) && (
                              <MessageTokens
                                content={emotes.has(name) ? name : results.emoteTokens[name]}
                                emotes={emotes}
                              />
                            )}
                            <span className="emote-name">{name}</span>
                          </>
                        ) : (
                          name
                        )}
                      </span>
                      <span className="count">{count.toLocaleString()}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="stats-empty">{empty}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
