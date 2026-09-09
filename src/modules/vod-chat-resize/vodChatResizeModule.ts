import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountVodChatResize } from '~/modules/vod-chat-resize/mountVodChatResize';
import {
  VodChatDefaultWidthSettingId,
  VodChatWidthDefault,
  VodChatWidthSettingId,
} from '~/modules/vod-chat-resize/vodChatResize';

export const ModuleId = 'vod-chat-resize';

const customWidthModule = DefineModule('TEXT', {
  label: 'Custom Chat Width',
  category: [Categorys.Chat, 'Appearance'],
  description: 'Sets the chat width in pixels. Dragging the handle saves a new default.',
  defaultValue: String(VodChatWidthDefault),
  defaultSetting: VodChatDefaultWidthSettingId,
  placeholder: String(VodChatWidthDefault),
  unit: 'px',
  disabledIf: { setting: ModuleId, equals: false },
});

export const Modules = {
  [ModuleId]: DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Appearance'],
    label: 'Resize Chat Width',
    description: 'Adds Kick-style chat resizing to live streams and VODs.',
    defaultValue: true,
    effect: (enabled): (() => void) => mountVodChatResize(enabled),
  }),
  [VodChatWidthSettingId]: customWidthModule,
};
