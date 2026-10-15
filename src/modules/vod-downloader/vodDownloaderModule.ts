import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountVodDownloader } from '~/modules/vod-downloader/mountVodDownloader';

export const ModuleId = 'vod-downloader';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'VODs'],
  label: 'VOD Downloader',
  description: 'Download VODs by quality, format, and time range.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountVodDownloader() : undefined),
});
