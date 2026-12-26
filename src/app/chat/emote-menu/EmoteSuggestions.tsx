import { createPortal } from 'react-dom';
import type { ChatEmote } from '~/types/emotes';
import { useEmoteSuggestions } from '~/composables/useEmoteSuggestions';
import { getEmoteIdentity } from '~/store/emotes/emoteStore';
interface EmoteSuggestionsProps {
  emotes: ChatEmote[];
  wrapper: HTMLElement;
  enabled: boolean;
}

export function EmoteSuggestions({ emotes, enabled, wrapper }: EmoteSuggestionsProps): React.JSX.Element | null {
  const { query, suggestions, selected, popupRef, select, captureSelection } = useEmoteSuggestions(
    emotes,
    enabled,
    wrapper,
  );
  if (!enabled || !query || !suggestions.length) return null;

  return createPortal(
    <div ref={popupRef} className="zenx-autocomplete" aria-label="Emote suggestions">
      <div className="zenx-autocomplete-header">
        <span>Emotes matching :{query.text}</span>
      </div>
      <div className="zenx-autocomplete-list">
        {suggestions.map((emote, index) => (
          <button
            className={index === selected ? 'active' : undefined}
            key={getEmoteIdentity(emote)}
            onPointerDown={(event) => {
              event.preventDefault();
              captureSelection();
            }}
            onClick={() => select(emote, true)}
          >
            <img src={emote.imageUrl} alt="" />
            <span className="zenx-autocomplete-name">{emote.name}</span>
            <span className="zenx-autocomplete-provider" data-provider={emote.provider}>
              {emote.provider === 'seventv' ? '7TV' : 'Kick'}
            </span>
          </button>
        ))}
      </div>
    </div>,
    wrapper.ownerDocument.body,
  );
}
