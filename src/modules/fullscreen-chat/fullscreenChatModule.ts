import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';

export const ModuleId = 'fullscreen-chat';

export const Modules = {
  [ModuleId]: DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Experience'],
    label: 'Fullscreen Chat',
    description: 'Keep rebuilt chat visible while watching fullscreen.',
    defaultValue: false,
  }),
  'fullscreen-chat-width': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Experience'],
    label: 'Chat Width',
    description: 'Adjust the width of chat in fullscreen.',
    defaultValue: 340,
    options: { min: 240, max: 600, step: 10, unit: 'px' },
    disabledIf: { setting: ModuleId, equals: false },
  }),
  'fullscreen-chat-transparency': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Experience'],
    label: 'Background Transparency',
    description: 'Show more of the video through chat while keeping messages readable.',
    defaultValue: 30,
    options: { min: 0, max: 100, step: 5, unit: '%' },
    disabledIf: { setting: ModuleId, equals: false },
  }),
  'fullscreen-chat-position': DefineModule('SELECT', {
    category: [Categorys.Chat, 'Experience'],
    label: 'Chat Position',
    description: 'Place chat along either side or in a corner of the video.',
    defaultValue: 'right',
    options: [
      { label: 'Right', value: 'right', description: 'Full height on the right.' },
      { label: 'Left', value: 'left', description: 'Full height on the left.' },
      { label: 'Top Right', value: 'top-right', description: 'Upper-right corner.' },
      { label: 'Top Left', value: 'top-left', description: 'Upper-left corner.' },
      { label: 'Bottom Right', value: 'bottom-right', description: 'Lower-right corner.' },
      { label: 'Bottom Left', value: 'bottom-left', description: 'Lower-left corner.' },
    ],
    disabledIf: { setting: ModuleId, equals: false },
  }),
};
