import { color, defineModule } from '~/modules/moduleDefinition';
import { applyZenXAccentColor, DefaultZenXAccentColor } from '~/modules/appearance/zenx-accent-color/zenxAccentColor';

export default defineModule(
  'zenx-accent-color',
  ['Appearance', 'Colors'],
  color({
    label: 'ZenX Accent Color',
    description: 'Changes the accent color used by ZenX.',
    defaultValue: DefaultZenXAccentColor,
    effect: applyZenXAccentColor,
  }),
);
