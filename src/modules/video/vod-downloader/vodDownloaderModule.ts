import { defineModule } from '~/modules/moduleDefinition';
import { mountVodDownloader } from '~/modules/video/vod-downloader/mountVodDownloader';

export default defineModule('vod-downloader', ['Video', 'VODs & Clips'], {
  label: 'VOD Downloader',
  description: 'Download VODs by quality, format, and time range.',
  start: mountVodDownloader,
});
