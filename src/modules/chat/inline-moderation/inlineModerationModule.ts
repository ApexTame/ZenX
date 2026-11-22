import { defineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export default defineModule('inline-moderation', ['Chat', 'Moderation'], {
  label: 'Inline Moderation',
  description: 'Adds delete, timeout, and ban buttons beside messages.',
  effect: (enabled) => setChatFeature('inlineModeration', enabled),
});
