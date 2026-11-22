import SelectBox from '~/app/settings/components/inputs/SelectBox';
import { useAutoMessageEmoteSearch } from '~/modules/chat/auto-messages/useAutoMessageEmoteSearch';
import type { ChatEmote } from '~/types/emotes';

interface AutoMessageEmotesProps {
  channel: string;
  onSelect: (emote: ChatEmote) => void;
}

export function AutoMessageEmotes({ channel, onSelect }: AutoMessageEmotesProps): React.JSX.Element {
  const emotes = useAutoMessageEmoteSearch(channel);
  return (
    <div className="zenx-auto-message-emotes">
      <div className="zenx-auto-message-emote-search">
        <input
          aria-label="Search emotes"
          placeholder="Search emotes…"
          value={emotes.query}
          onChange={(event) => emotes.setQuery(event.currentTarget.value)}
        />
        <SelectBox
          value={emotes.filter}
          options={emotes.filters}
          ariaLabel="Filter emotes by channel or source"
          onChange={emotes.setFilter}
        />
      </div>
      <div className="zenx-auto-message-emote-results" aria-label="Available emotes" aria-busy={emotes.loading}>
        {!emotes.emotes.length ? (
          <span className="zenx-auto-message-hint" role="status">
            {emotes.loading ? 'Loading emotes…' : emotes.error || 'No matching emotes.'}
          </span>
        ) : (
          <div className="zenx-auto-message-emote-grid">
            {emotes.emotes.map((emote) => (
              <button
                key={`${emote.provider}:${emote.id}:${emote.name}`}
                title={`${emote.name} · ${emote.provider === 'kick' ? 'Kick' : '7TV'}`}
                aria-label={`Insert ${emote.name}`}
                onClick={() => onSelect(emote)}
              >
                <img src={emote.imageUrl} alt="" loading="lazy" decoding="async" />
              </button>
            ))}
          </div>
        )}
        {emotes.hasMore ? (
          <button className="zenx-auto-message-emote-more" onClick={emotes.showMore}>
            Show more emotes
          </button>
        ) : null}
      </div>
    </div>
  );
}
