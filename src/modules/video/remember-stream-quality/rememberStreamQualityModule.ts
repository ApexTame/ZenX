import { defineModule } from '~/modules/moduleDefinition';
import { startRememberStreamQuality } from '~/modules/video/remember-stream-quality/rememberStreamQuality';

export default defineModule('remember-stream-quality', ['Video', 'Stream Quality'], {
  label: 'Remember Stream Quality',
  description: 'Restores your last selected stream quality when Auto Max Quality is off.',
  disabledIf: { setting: 'auto-max-quality', equals: true },
  start: startRememberStreamQuality,
});
