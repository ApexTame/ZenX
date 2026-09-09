import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'inline-moderation';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Inline Moderation',
  description: 'Shows compact delete, timeout, and ban buttons beside messages you can moderate.',
  defaultValue: false,
  effect: (enabled): void => setChatFeature('inlineModeration', enabled),
});
