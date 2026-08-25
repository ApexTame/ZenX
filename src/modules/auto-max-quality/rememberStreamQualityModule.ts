import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { startRememberStreamQuality } from '~/modules/remember-stream-quality/rememberStreamQuality';

export const ModuleId = 'remember-stream-quality';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Video'],
  label: 'Remember Stream Quality',
  description: 'Restores your last selected stream quality.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startRememberStreamQuality() : undefined),
});
