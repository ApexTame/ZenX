import { getEmoteKey } from '~/common/emotes';
import { useFavoriteQuickEmotes } from '~/modules/favorite-quick-emotes/useFavoriteQuickEmotes';
import { FavoriteQuickEmote } from '~/modules/favorite-quick-emotes/components/FavoriteQuickEmote';

export function FavoriteQuickEmotes({ channelSlug }: { channelSlug: string }): React.JSX.Element {
  const { favoriteEmotes, sendEmote } = useFavoriteQuickEmotes(channelSlug);
  return (
    <div className={`zenx-favorite-quick-emotes${favoriteEmotes.length ? '' : ' empty'}`}>
      {favoriteEmotes.map((emote) => (
        <FavoriteQuickEmote key={getEmoteKey(emote)} emote={emote} onSend={sendEmote} />
      ))}
    </div>
  );
}
