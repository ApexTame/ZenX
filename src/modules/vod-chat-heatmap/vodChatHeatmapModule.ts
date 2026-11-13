import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startVodChatHeatmap } from '~/modules/vod-chat-heatmap/mountVodChatHeatmap';

export const ModuleId = 'vod-chat-heatmap';
export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'VODs'],
  label: 'VOD Chat Heatmap',
  description: 'Shows chat activity, emotes, and recorded moments above the seek bar.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startVodChatHeatmap() : undefined),
});
