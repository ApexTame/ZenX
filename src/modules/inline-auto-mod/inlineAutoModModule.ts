import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'inline-auto-mod';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Show AutoMod Detection',
  description: 'Shows AutoMod details on deleted messages.',
  defaultValue: false,
  effect: (enabled): void => setChatFeature('inlineAutoMod', enabled),
});
