import { defineModules, toggle } from '~/modules/moduleDefinition';

export default defineModules(['Appearance', 'Cosmetics'], {
  'seven-tv-badges': toggle({
    label: '7TV Badges',
    description: 'Shows 7TV badges in chat.',
    defaultValue: true,
  }),
  'username-paints': toggle({
    label: 'Username Paints',
    description: 'Shows 7TV username paints in chat.',
    defaultValue: true,
  }),
});
