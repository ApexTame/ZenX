import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountCleanClips } from './mountCleanClips';

export const ModuleId = 'clean-clips';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Clips'],
  label: 'Clean Clip Downloader',
  description: 'Download clips without Kick outro and watermark.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountCleanClips() : undefined),
});
