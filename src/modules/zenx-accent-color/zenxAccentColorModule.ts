import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { applyZenXAccentColor, DefaultZenXAccentColor } from '~/modules/zenx-accent-color/zenxAccentColor';

export const ModuleId = 'zenx-accent-color';

export const Module = DefineModule('COLOR', {
  category: [Categorys.General, 'Appearance'],
  label: 'ZenX Accent Color',
  description: 'Choose the accent used by ZenX menus, controls, and default reply highlights.',
  defaultValue: DefaultZenXAccentColor,
  effect: applyZenXAccentColor,
});
