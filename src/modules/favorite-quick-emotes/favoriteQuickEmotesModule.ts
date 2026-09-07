import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountFavoriteQuickEmotes } from '~/modules/favorite-quick-emotes/mountFavoriteQuickEmotes';

export const ModuleId = 'favorite-quick-emotes';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Emotes'],
  label: 'Favorite Quick Emotes',
  description: "Replaces Kick's quick emotes with your favorites emotes.",
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountFavoriteQuickEmotes() : undefined),
});
