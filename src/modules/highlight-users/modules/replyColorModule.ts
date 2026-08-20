import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { DefaultZenXAccentColor } from '~/modules/zenx-accent-color/zenxAccentColor';
import { ReplyColorSettingId } from '~/modules/highlight-users/highlightUsers';

export const ModuleId = ReplyColorSettingId;

export const Module = DefineModule('COLOR', {
  category: [Categorys.Chat, 'User'],
  label: 'Reply color',
  description: 'Used when someone directly replies to one of your messages.',
  defaultValue: DefaultZenXAccentColor,
});
