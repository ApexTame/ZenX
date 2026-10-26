import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'emote-tab-completion';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Input'],
  label: 'Emote Tab Completion',
  description: 'Press Tab after an emote name to open suggestions.',
  defaultValue: true,
  disabledIf: { setting: 'emote-suggestions', equals: false },
  effect: (enabled): void => setChatFeature('emoteTabCompletion', enabled),
});
