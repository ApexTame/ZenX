import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startRememberVolume } from '~/modules/remember-volume/rememberVolume';

export const ModuleId = 'remember-volume';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Player'],
  label: 'Remember Volume',
  description: 'Keeps your last volume when opening another stream or VOD.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startRememberVolume() : undefined),
});
