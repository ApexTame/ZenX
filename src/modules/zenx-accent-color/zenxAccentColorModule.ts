import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { applyZenXAccentColor, DefaultZenXAccentColor } from '~/modules/zenx-accent-color/zenxAccentColor';

export const ModuleId = 'zenx-accent-color';

export const Module = DefineModule('COLOR', {
  category: [Categorys.Appearance, 'Colors'],
  label: 'ZenX Accent Color',
  description: 'Changes the accent color used by ZenX.',
  defaultValue: DefaultZenXAccentColor,
  effect: applyZenXAccentColor,
});
