import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startVodChatHeatmap } from '~/modules/vod-chat-heatmap/mountVodChatHeatmap';

export const ModuleId = 'vod-chat-heatmap';
export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'VODs'],
  label: 'VOD Chat Heatmap',
  description: 'Shows VOD chat activity; click a busy moment to jump.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startVodChatHeatmap() : undefined),
});
