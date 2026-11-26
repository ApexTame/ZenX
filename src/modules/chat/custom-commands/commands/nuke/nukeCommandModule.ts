import { readModuleSetting, setModuleSetting } from '~/db/moduleSettings';
import { defineModule, select, text } from '~/modules/moduleDefinition';
import { CustomCommandMenu } from '../../components/CustomCommandMenu';
import {
  NUKE_ACTION,
  NUKE_ENABLED,
  NUKE_FUTURE,
  NUKE_LOOKBACK,
  NUKE_PROTECT,
  NUKE_REASON,
  NUKE_TIMEOUT,
} from './settings';

export default defineModule(NUKE_ENABLED, ['Chat', 'Moderation'], {
  label: 'Nuke Command',
  description: 'Bulk delete, time out, or ban matching messages with /nuke.',
  effect: (enabled) => {
    const legacyEnabled = readModuleSetting('action-command');
    const needsMigration = readModuleSetting(NUKE_ENABLED) === undefined && typeof legacyEnabled === 'boolean';
    if (needsMigration && legacyEnabled !== enabled) setModuleSetting(NUKE_ENABLED, legacyEnabled);
  },
  chat: CustomCommandMenu,
  children: {
    [NUKE_ACTION]: select({
      label: 'Default Nuke Action',
      description: 'Action used when none is specified in /nuke.',
      defaultValue: 'timeout',
      options: [
        { label: 'Timeout', value: 'timeout', description: 'Temporarily time out matching users.' },
        { label: 'Delete', value: 'delete', description: 'Delete matching messages without timing out.' },
        { label: 'Ban', value: 'ban', description: 'Permanently ban matching users.' },
      ],
    }),
    [NUKE_TIMEOUT]: text({
      label: 'Default Timeout Duration',
      description: 'Default timeout length in minutes (1m to 7d).',
      defaultValue: '10',
      placeholder: '10',
      unit: 'min',
    }),
    [NUKE_LOOKBACK]: text({
      label: 'Default Lookback Window',
      description: 'Past chat history to scan in seconds (max 1800s).',
      defaultValue: '300',
      placeholder: '300',
      unit: 'sec',
    }),
    [NUKE_FUTURE]: text({
      label: 'Default Follow-Up Window',
      description: 'Seconds to keep matching incoming messages (0 disables).',
      defaultValue: '0',
      placeholder: '0',
      unit: 'sec',
    }),
    [NUKE_REASON]: text({
      label: 'Default Nuke Reason',
      description: 'Default reason attached to bans and timeouts.',
      defaultValue: 'Nuked',
      placeholder: 'Nuked',
    }),
    [NUKE_PROTECT]: select({
      label: 'Protected Chatters',
      description: 'Extra roles skipped by /nuke (mods and staff are always skipped).',
      defaultValue: 'mods',
      options: [
        { label: 'None', value: 'mods', description: 'Only skip mods and staff.' },
        { label: 'VIPs, OGs & Founders', value: 'vips', description: 'Skip VIPs, OGs, and Founders.' },
        {
          label: 'VIPs, OGs, Founders & Subs',
          value: 'subs',
          description: 'Skip VIPs, OGs, Founders, and Subs.',
        },
      ],
    }),
  },
});
