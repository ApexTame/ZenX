import type { ChatEmote } from '~/types/emotes';

interface FavoriteQuickEmoteProps {
  emote: ChatEmote;
  onSend: (emote: ChatEmote) => void;
}

export function FavoriteQuickEmote({ emote, onSend }: FavoriteQuickEmoteProps) {
  return (
    <button
      title={emote.name}
      aria-label={`Send ${emote.name}`}
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => onSend(emote)}
    >
      <img src={emote.imageUrl} alt={emote.name} draggable={false} decoding="async" />
    </button>
  );
}
