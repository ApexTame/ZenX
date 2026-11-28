import { defineModule } from '~/modules/moduleDefinition';
import { startVodChatHeatmap } from '~/modules/video/vod-chat-heatmap/mountVodChatHeatmap';

export default defineModule('vod-chat-heatmap', ['Video', 'VODs & Clips'], {
  label: 'VOD Chat Heatmap',
  description: 'Shows chat activity, emotes, and recorded moments above the seek bar.',
  disabledIf: { setting: 'vod-sections', equals: true },
  start: startVodChatHeatmap,
});
