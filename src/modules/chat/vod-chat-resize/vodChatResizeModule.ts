import { defineModule, text } from '~/modules/moduleDefinition';
import { mountVodChatResize } from '~/modules/chat/vod-chat-resize/mountVodChatResize';
import {
  VodChatDefaultWidthSettingId,
  VodChatWidthDefault,
  VodChatWidthSettingId,
} from '~/modules/chat/vod-chat-resize/vodChatResize';

export default defineModule('vod-chat-resize', ['Chat', 'General'], {
  label: 'Resize Chat Width',
  description: 'Adds Kick-style chat resizing to live streams and VODs.',
  defaultValue: true,
  effect: mountVodChatResize,
  children: {
    [VodChatWidthSettingId]: text({
      label: 'Custom Chat Width',
      description: 'Sets chat width in pixels; dragging saves the size.',
      defaultValue: String(VodChatWidthDefault),
      defaultSetting: VodChatDefaultWidthSettingId,
      placeholder: String(VodChatWidthDefault),
      unit: 'px',
    }),
  },
});
