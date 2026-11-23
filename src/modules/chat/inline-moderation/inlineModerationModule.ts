import { defineModule } from '~/modules/moduleDefinition';

export default defineModule('inline-moderation', ['Chat', 'Moderation'], {
  label: 'Inline Moderation',
  description: 'Adds delete, timeout, and ban buttons beside messages.',
});
