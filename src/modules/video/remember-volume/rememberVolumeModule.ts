import { defineModule } from '~/modules/moduleDefinition';
import { startRememberVolume } from '~/modules/video/remember-volume/rememberVolume';

export default defineModule('remember-volume', ['Video', 'Audio'], {
  label: 'Remember Volume',
  description: 'Keeps your last volume when opening another stream or VOD.',
  start: startRememberVolume,
});
