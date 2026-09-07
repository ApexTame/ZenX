import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import type { ModuleDefinition } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export const Modules: Record<string, ModuleDefinition> = {
  'seven-tv-badges': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Cosmetics'],
    label: '7TV Badges',
    description: 'Shows 7TV badges in chat.',
    defaultValue: true,
    effect: (enabled): void => setChatFeature('sevenTvBadges', enabled),
  }),
  'username-paints': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Cosmetics'],
    label: 'Username Paints',
    description: 'Shows 7TV username paints in chat.',
    defaultValue: true,
    effect: (enabled): void => setChatFeature('sevenTvUsernamePaints', enabled),
  }),
};
