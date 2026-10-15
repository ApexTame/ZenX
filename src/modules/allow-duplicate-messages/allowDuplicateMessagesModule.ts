import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startAllowDuplicateMessages } from '~/modules/allow-duplicate-messages/allowDuplicateMessages';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Input'],
  label: 'Bypass Duplicate Message Check',
  description: 'Allows sending the same message more than once.',
  defaultValue: false,
  effect: (enabled) => {
    if (enabled) return startAllowDuplicateMessages();
  },
});
