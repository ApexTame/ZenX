import { Categorys } from '~/app/settings/settings';
import { readModuleSetting, setModuleSetting } from '~/db/moduleSettings';
import { CustomCommandMenu } from '~/modules/custom-commands/components/CustomCommandMenu';
import { NukeSettingIds } from '~/modules/custom-commands/commands/nuke/nukeSettings';
import { DefineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = NukeSettingIds.enabled;

const category: [number, string] = [Categorys.Chat, 'Moderation'];
const disabledIf = { setting: ModuleId, equals: false };

export const Modules = {
  [ModuleId]: DefineModule('TOGGLE', {
    category,
    label: 'Nuke Command',
    description: 'Enable /nuke to delete, time out or ban matching spam use carefully. /help nuke',
    defaultValue: false,
    effect: (enabled): (() => void) => {
      const legacy = readModuleSetting('action-command');
      if (readModuleSetting(ModuleId) === undefined && typeof legacy === 'boolean') {
        setChatFeature('actionCommand', legacy);
        void setModuleSetting(ModuleId, legacy);
      } else setChatFeature('actionCommand', enabled);
      return (): void => setChatFeature('actionCommand', false);
    },
  }),
  [NukeSettingIds.action]: DefineModule('SELECT', {
    category,
    label: 'Default Nuke Action',
    description: 'Action used when none is specified.',
    defaultValue: 'timeout',
    disabledIf,
    options: [
      { label: 'Timeout', value: 'timeout', description: 'Temporarily restrict each matching author.' },
      { label: 'Delete', value: 'delete', description: 'Remove each matching message.' },
      { label: 'Ban', value: 'ban', description: 'Permanently restrict each matching author.' },
    ],
  }),
  [NukeSettingIds.timeout]: DefineModule('TEXT', {
    category,
    label: 'Nuke Timeout Duration',
    description: 'Default timeout length in minutes. Maximum 7 days.',
    defaultValue: '10',
    unit: 'min',
    placeholder: '10',
    disabledIf,
  }),
  [NukeSettingIds.watch]: DefineModule('TEXT', {
    category,
    label: 'Nuke Follow-Up Window',
    description: 'Seconds to keep matching new messages. Use 0 to turn off. Maximum 600.',
    defaultValue: '0',
    unit: 'sec',
    placeholder: '0',
    disabledIf,
  }),
  [NukeSettingIds.normalize]: DefineModule('TOGGLE', {
    category,
    label: 'Normalize Nuke Text',
    description: 'Match spam with hidden characters and look-alike letters. Regex uses its own flags.',
    defaultValue: true,
    disabledIf,
  }),
  [NukeSettingIds.suggestions]: DefineModule('TOGGLE', {
    category,
    label: 'Nuke Pattern Suggestions',
    description: 'Find repeated spam patterns from /help nuke.',
    defaultValue: true,
    disabledIf,
  }),
};

export const Chat = CustomCommandMenu;
