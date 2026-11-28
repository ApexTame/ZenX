import { defineModule } from '~/modules/moduleDefinition';
import { startVodSections } from '~/modules/video/vod-sections/mountVodSections';

export default defineModule('vod-sections', ['Video', 'VODs & Clips'], {
  label: 'VOD Sections',
  description: 'Show auto-detected topic sections on the VOD seek bar.',
  disabledIf: { setting: 'vod-chat-heatmap', equals: true },
  start: startVodSections,
});
