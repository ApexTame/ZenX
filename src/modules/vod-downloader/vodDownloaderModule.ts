import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountVodDownloader } from '~/modules/vod-downloader/mountVodDownloader';

export const ModuleId = 'vod-downloader';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'VODs'],
  label: 'VOD Downloader',
  description: 'Downloads Kick VODs in your chosen quality, format, and time range.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountVodDownloader() : undefined),
});
