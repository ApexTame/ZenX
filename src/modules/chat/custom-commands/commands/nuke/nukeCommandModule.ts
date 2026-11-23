import { readModuleSetting, setModuleSetting } from '~/db/moduleSettings';
import { defineModule, select, text } from '~/modules/moduleDefinition';
import { CustomCommandMenu } from '../../components/CustomCommandMenu';
import { NUKE_ACTION, NUKE_ENABLED, NUKE_FUTURE, NUKE_TIMEOUT } from './settings';

export default defineModule(NUKE_ENABLED, ['Chat', 'Moderation'], {
  label: 'Nuke Command',
  description: 'Delete, time out or ban matching spam. Use carefully. /help nuke',
  effect: (enabled) => {
    const legacyEnabled = readModuleSetting('action-command');
    const needsMigration = readModuleSetting(NUKE_ENABLED) === undefined && typeof legacyEnabled === 'boolean';
    if (needsMigration && legacyEnabled !== enabled) void setModuleSetting(NUKE_ENABLED, legacyEnabled);
  },
  chat: CustomCommandMenu,
  children: {
    [NUKE_ACTION]: select({
      label: 'Default Nuke Action',
      description: 'Action used when none is specified.',
      defaultValue: 'timeout',
      options: [
        { label: 'Timeout', value: 'timeout', description: 'Temporarily restrict matching users.' },
        { label: 'Delete', value: 'delete', description: 'Remove matching messages.' },
        { label: 'Ban', value: 'ban', description: 'Permanently restrict matching users.' },
      ],
    }),
    [NUKE_TIMEOUT]: text({
      label: 'Nuke Timeout Duration',
      description: 'Default timeout in minutes, from 1 minute to 7 days.',
      defaultValue: '10',
      placeholder: '10',
      unit: 'min',
    }),
    [NUKE_FUTURE]: text({
      label: 'Nuke Follow-Up Window',
      description: 'Seconds to keep matching new messages. 0 turns it off; maximum 600.',
      defaultValue: '0',
      placeholder: '0',
      unit: 'sec',
    }),
  },
});
