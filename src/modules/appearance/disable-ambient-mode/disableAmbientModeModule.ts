import { startDisableAmbientMode } from '~/modules/appearance/disable-ambient-mode/disableAmbientMode';
import { defineModule } from '~/modules/moduleDefinition';

export default defineModule('disable-ambient-mode', ['Appearance', 'Colors'], {
  label: 'Disable Ambient Mode',
  description: "Disables Kick's ambient glow.",
  start: startDisableAmbientMode,
});
