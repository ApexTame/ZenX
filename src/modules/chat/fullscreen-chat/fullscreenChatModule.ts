import { defineModule, select, slider } from '~/modules/moduleDefinition';

export default defineModule('fullscreen-chat', ['Chat', 'General'], {
  label: 'Fullscreen Chat',
  description: 'Keep rebuilt chat visible while watching fullscreen.',
  children: {
    'fullscreen-chat-position': select({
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
    }),
    'fullscreen-chat-width': slider({
      label: 'Chat Width',
      description: 'Adjust the width of chat in fullscreen.',
      defaultValue: 340,
      min: 240,
      max: 600,
      step: 10,
      unit: 'px',
    }),
    'fullscreen-chat-transparency': slider({
      label: 'Background Transparency',
      description: 'Sets how much video shows through fullscreen chat.',
      defaultValue: 30,
      min: 0,
      max: 100,
      step: 5,
      unit: '%',
    }),
  },
});
