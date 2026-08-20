import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { applyZenXAccentColor, DefaultZenXAccentColor } from '~/modules/zenx-accent-color/zenxAccentColor';

export const ModuleId = 'zenx-accent-color';

export const Module = DefineModule('COLOR', {
  category: [Categorys.General, 'Appearance'],
  label: 'ZenX Accent Color',
  description: 'Changes the accent color used by ZenX.',
  defaultValue: DefaultZenXAccentColor,
  effect: applyZenXAccentColor,
});
