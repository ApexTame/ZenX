import { getEmoteIdentity } from '~/store/emotes/emoteStore';
import { useFavoriteQuickEmotes } from '~/modules/chat/favorite-quick-emotes/useFavoriteQuickEmotes';
import { FavoriteQuickEmote } from '~/modules/chat/favorite-quick-emotes/components/FavoriteQuickEmote';

export function FavoriteQuickEmotes({ channelSlug }: { channelSlug: string }): React.JSX.Element {
  const { favoriteEmotes, sendEmote } = useFavoriteQuickEmotes(channelSlug);
  return (
    <div className="zenx-quick-emotes" data-empty={!favoriteEmotes.length || undefined}>
      {favoriteEmotes.map((emote) => (
        <FavoriteQuickEmote key={getEmoteIdentity(emote)} emote={emote} onSend={sendEmote} />
      ))}
    </div>
  );
}
