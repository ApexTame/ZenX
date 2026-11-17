import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { readModuleSetting, setModuleSetting } from '~/db/moduleSettings';
import { setChatFeature } from '~/store/chatFeatures';
import { CustomCommandMenu } from '../../components/CustomCommandMenu';
import { NUKE_ENABLED, NUKE_ACTION, NUKE_TIMEOUT, NUKE_FUTURE } from './settings';

export const ModuleId = NUKE_ENABLED;
const category: [number, string] = [Categorys.Chat, 'Moderation'];
const disabledIf = { setting: NUKE_ENABLED, equals: false };

export const Modules = {
  [NUKE_ENABLED]: DefineModule('TOGGLE', {
    category,
    label: 'Nuke Command',
    description: 'Delete, time out or ban matching spam. Use carefully. /help nuke',
    defaultValue: false,
    effect: (enabled): (() => void) => {
      const legacyEnabled = readModuleSetting('action-command');
      const needsMigration = readModuleSetting(NUKE_ENABLED) === undefined && typeof legacyEnabled === 'boolean';
      const nukeEnabled = needsMigration ? legacyEnabled : enabled;

      setChatFeature('actionCommand', nukeEnabled);
      if (nukeEnabled !== enabled) void setModuleSetting(NUKE_ENABLED, nukeEnabled);
      return (): void => setChatFeature('actionCommand', false);
    },
  }),
  [NUKE_ACTION]: DefineModule('SELECT', {
    category,
    label: 'Default Nuke Action',
    description: 'Action used when none is specified.',
    defaultValue: 'timeout',
    disabledIf,
    options: [
      { label: 'Timeout', value: 'timeout', description: 'Temporarily restrict matching users.' },
      { label: 'Delete', value: 'delete', description: 'Remove matching messages.' },
      { label: 'Ban', value: 'ban', description: 'Permanently restrict matching users.' },
    ],
  }),
  [NUKE_TIMEOUT]: DefineModule('TEXT', {
    category,
    label: 'Nuke Timeout Duration',
    description: 'Default timeout in minutes, from 1 minute to 7 days.',
    defaultValue: '10',
    placeholder: '10',
    unit: 'min',
    disabledIf,
  }),
  [NUKE_FUTURE]: DefineModule('TEXT', {
    category,
    label: 'Nuke Follow-Up Window',
    description: 'Seconds to keep matching new messages. 0 turns it off; maximum 600.',
    defaultValue: '0',
    placeholder: '0',
    unit: 'sec',
    disabledIf,
  }),
};

export const Chat = CustomCommandMenu;
