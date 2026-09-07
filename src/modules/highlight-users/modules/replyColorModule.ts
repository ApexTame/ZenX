import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { DefaultZenXAccentColor } from '~/modules/zenx-accent-color/zenxAccentColor';
import { ReplyColorSettingId } from '~/modules/highlight-users/highlightUsers';

export const ModuleId = ReplyColorSettingId;

export const Module = DefineModule('COLOR', {
  category: [Categorys.Chat, 'Highlights'],
  label: 'Reply color',
  description: 'Sets the highlight color for replies to you.',
  defaultValue: DefaultZenXAccentColor,
});
