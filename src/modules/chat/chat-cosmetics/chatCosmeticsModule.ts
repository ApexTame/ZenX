import { defineModules, toggle } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export default defineModules(['Appearance', 'Cosmetics'], {
  'seven-tv-badges': toggle({
    label: '7TV Badges',
    description: 'Shows 7TV badges in chat.',
    defaultValue: true,
    effect: (enabled) => setChatFeature('sevenTvBadges', enabled),
  }),
  'username-paints': toggle({
    label: 'Username Paints',
    description: 'Shows 7TV username paints in chat.',
    defaultValue: true,
    effect: (enabled) => setChatFeature('sevenTvUsernamePaints', enabled),
  }),
});
