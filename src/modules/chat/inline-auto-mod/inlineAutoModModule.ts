import { defineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export default defineModule('inline-auto-mod', ['Chat', 'Moderation'], {
  label: 'Show AutoMod Detection',
  description: 'Shows AutoMod details on deleted messages.',
  effect: (enabled) => setChatFeature('inlineAutoMod', enabled),
});
