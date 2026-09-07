import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountScreenshotButton } from '~/modules/screenshot-button/screenshotButton';

export const ModuleId = 'screenshot-button';

export const Module = DefineModule('SELECT', {
  category: [Categorys.Video, 'Player'],
  label: 'Screenshot Button',
  description: 'Adds a player button to copy or save the current frame.',
  options: [
    { label: 'Disabled', value: 'disabled' },
    { label: 'Save', value: 'save' },
    { label: 'Copy', value: 'copy' },
    { label: 'Copy and Save', value: 'copy-save' },
  ],
  defaultValue: 'disabled',
  effect: (mode): (() => void) | undefined =>
    mode === 'save' || mode === 'copy' || mode === 'copy-save' ? mountScreenshotButton(mode) : undefined,
});
