import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'inline-auto-mod';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Show AutoMod Detection',
  description: 'Show AutoMod removals and AutoMod violations in the chat.',
  defaultValue: false,
  order: 20,
  effect: (): (() => void) => {
    setChatFeature('inlineAutoMod', true);
    return (): void => setChatFeature('inlineAutoMod', false);
  },
});
