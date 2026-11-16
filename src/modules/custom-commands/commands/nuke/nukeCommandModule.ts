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
    description:
      'Take control of coordinated spam with /nuke. Match messages or usernames across up to 5,000 collected messages, review the targets, then delete, time out, or ban. Broad patterns can affect many people; review them carefully.',
    defaultValue: false,
    effect: (enabled): (() => void) => {
      const legacy = readModuleSetting('action-command');
      if (readModuleSetting(ModuleId) === undefined && typeof legacy === 'boolean') {
        // defaultSetting only controls the reset button, so migrate through persistence.
        setChatFeature('actionCommand', legacy);
        void setModuleSetting(ModuleId, legacy);
      } else setChatFeature('actionCommand', enabled);
      return (): void => setChatFeature('actionCommand', false);
    },
  }),
  [NukeSettingIds.action]: DefineModule('SELECT', {
    category,
    label: 'Default Nuke Action',
    description: 'Action used when a /nuke command does not specify one. Every run starts with a target review.',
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
    description: 'Default timeout length, from 1 minute to 10,080 minutes (7 days).',
    defaultValue: '10',
    unit: 'min',
    placeholder: '10',
    disabledIf,
  }),
  [NukeSettingIds.past]: DefineModule('TEXT', {
    category,
    label: 'Nuke History Window',
    description:
      'How far back to match, in seconds (up to 86,400). Use 0 for all collected history, capped at 5,000 messages. History starts when Nuke is enabled; older server messages are not downloaded.',
    defaultValue: '0',
    unit: 'sec',
    placeholder: '0',
    disabledIf,
  }),
  [NukeSettingIds.watch]: DefineModule('TEXT', {
    category,
    label: 'Nuke Follow-Up Window',
    description: 'Continue matching new messages after execution, from 0 to 600 seconds. Use 0 to act on history only.',
    defaultValue: '0',
    unit: 'sec',
    placeholder: '0',
    disabledIf,
  }),
  [NukeSettingIds.normalize]: DefineModule('TOGGLE', {
    category,
    label: 'Normalize Nuke Text',
    description:
      'Catch literal spam hidden by letter case, invisible characters, full-width text, and common look-alike letters. Regex keeps its own flags.',
    defaultValue: true,
    disabledIf,
  }),
  [NukeSettingIds.suggestions]: DefineModule('TOGGLE', {
    category,
    label: 'Nuke Pattern Suggestions',
    description:
      'Offer patterns for repeated messages, changing numbers, and shared links across multiple authors. Suggestions never run automatically.',
    defaultValue: true,
    disabledIf,
  }),
};

export const Chat = CustomCommandMenu;
