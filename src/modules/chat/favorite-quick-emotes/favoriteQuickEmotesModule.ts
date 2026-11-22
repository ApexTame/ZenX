import { defineModule } from '~/modules/moduleDefinition';
import { mountFavoriteQuickEmotes } from '~/modules/chat/favorite-quick-emotes/mountFavoriteQuickEmotes';

export default defineModule('favorite-quick-emotes', ['Chat', 'Emotes'], {
  label: 'Favorite Quick Emotes',
  description: "Replaces Kick's quick emotes with your favorites emotes.",
  start: mountFavoriteQuickEmotes,
});
