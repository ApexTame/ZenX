import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'inline-auto-mod';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Show AutoMod Detection',
  description: 'Show AutoMod removals and violations in chat',
  defaultValue: false,
  effect: (): (() => void) => {
    setChatFeature('inlineAutoMod', true);
    return (): void => setChatFeature('inlineAutoMod', false);
  },
});
