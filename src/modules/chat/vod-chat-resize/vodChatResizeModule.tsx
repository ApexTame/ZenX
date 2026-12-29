import { defineModule, text } from '~/modules/moduleDefinition';
import { mountComponent } from '~/modules/mountComponent';
import { VodChatResize } from '~/modules/chat/vod-chat-resize/components/VodChatResizeFeature';
import {
  VodChatDefaultWidthSettingId,
  VodChatWidthDefault,
  VodChatWidthSettingId,
} from '~/modules/chat/vod-chat-resize/vodChatResize';

export default defineModule('vod-chat-resize', ['Chat', 'General'], {
  label: 'Resize Chat Width',
  description: 'Adds Kick-style chat resizing to live streams and VODs.',
  defaultValue: true,
  effect: (enabled) => mountComponent(document.body, <VodChatResize enabled={enabled} />).unmount,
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
