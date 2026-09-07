import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startVodResume } from '~/modules/vod-resume/vodResume';

export const ModuleId = 'vod-resume';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'VODs'],
  label: 'VOD Resume',
  description: 'Continues VODs where you left off.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startVodResume() : undefined),
});
