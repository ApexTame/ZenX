import { createPortal } from 'react-dom';
import type { ChatEmote } from '~/types/emotes';
import { useEmoteSuggestions } from '~/composables/useEmoteSuggestions';
interface EmoteSuggestionsProps {
  emotes: ChatEmote[];
  wrapper: HTMLElement;
  enabled: boolean;
}

export function EmoteSuggestions({ emotes, enabled, wrapper }: EmoteSuggestionsProps): React.JSX.Element | null {
  const { query, suggestions, selected, position, select, captureSelection } = useEmoteSuggestions(
    emotes,
    enabled,
    wrapper,
  );
  if (!enabled || !query || !suggestions.length) return null;

  return createPortal(
    <div className="zenx-emote-suggestions" style={position} aria-label="Emote suggestions">
      <div className="zenx-emote-suggestions-title">
        <span>Emotes matching :{query.text}</span>
      </div>
      <div className="zenx-emote-suggestions-list">
        {suggestions.map((emote, index) => (
          <button
            className={index === selected ? 'active' : undefined}
            key={`${emote.provider}-${emote.id}-${emote.name}`}
            onPointerDown={(event) => {
              event.preventDefault();
              captureSelection();
            }}
            onClick={() => select(emote, true)}
          >
            <img src={emote.imageUrl} alt="" />
            <span className="zenx-emote-suggestion-name">{emote.name}</span>
            <span className="zenx-emote-suggestion-provider" data-provider={emote.provider}>
              {emote.provider === 'seventv' ? '7TV' : 'Kick'}
            </span>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
