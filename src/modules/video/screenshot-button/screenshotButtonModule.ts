import ShortcutInput from '~/app/settings/components/inputs/ShortcutInput';
import { defineModule, select, text } from '~/modules/moduleDefinition';
import { mountScreenshotButton, screenshotShortcutSettingId } from '~/modules/video/screenshot-button/screenshotButton';

export default defineModule(
  'screenshot-button',
  ['Video', 'Player'],
  select({
    label: 'Screenshot Button',
    description: 'Adds a player button to copy or save the current frame.',
    defaultValue: 'disabled',
    options: [
      { label: 'Disabled', value: 'disabled', description: 'Hide the screenshot button.' },
      { label: 'Save', value: 'save', description: 'Save screenshots to your downloads.' },
      { label: 'Copy', value: 'copy', description: 'Copy screenshots to your clipboard.' },
      { label: 'Copy and Save', value: 'copy-save', description: 'Copy and download each screenshot.' },
    ],
    effect: (mode) =>
      mode === 'save' || mode === 'copy' || mode === 'copy-save' ? mountScreenshotButton(mode) : undefined,
    children: {
      [screenshotShortcutSettingId]: text({
        label: 'Screenshot Keybind',
        description: 'Set a keybind to take a screenshot.',
        defaultValue: '',
        input: ShortcutInput,
      }),
    },
  }),
);
