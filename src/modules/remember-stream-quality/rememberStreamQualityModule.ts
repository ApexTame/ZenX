import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startRememberStreamQuality } from '~/modules/remember-stream-quality/rememberStreamQuality';

export const ModuleId = 'remember-stream-quality';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Stream Quality'],
  label: 'Remember Stream Quality',
  description: 'Restores your last selected stream quality.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startRememberStreamQuality() : undefined),
});
