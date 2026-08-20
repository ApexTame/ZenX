import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { startAutoTheatreMode } from '~/modules/auto-theatre-mode/autoTheatreMode';

export const ModuleId = 'auto-theatre-mode';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Video'],
  label: 'Auto Theatre Mode',
  description: 'Automatically opens streams and videos in theatre mode.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startAutoTheatreMode() : undefined),
});
