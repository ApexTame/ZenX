import { getEmoteKey } from '~/common/emotes';
import { useFavoriteQuickEmotes } from '~/modules/favorite-quick-emotes/useFavoriteQuickEmotes';

export function FavoriteQuickEmotes(): React.JSX.Element {
  const { favoriteEmotes, sendEmote } = useFavoriteQuickEmotes();
  return (
    <div className={`zenx-favorite-quick-emotes${favoriteEmotes.length ? '' : ' empty'}`}>
      {favoriteEmotes.map((emote) => (
        <button
          key={getEmoteKey(emote)}
          title={emote.name}
          aria-label={`Send ${emote.name}`}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => sendEmote(emote)}
        >
          <img src={emote.imageUrl} alt={emote.name} draggable={false} decoding="async" />
        </button>
      ))}
    </div>
  );
}
