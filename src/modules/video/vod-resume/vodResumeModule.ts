import { defineModule } from '~/modules/moduleDefinition';
import { startVodResume } from '~/modules/video/vod-resume/vodResume';

export default defineModule('vod-resume', ['Video', 'VODs & Clips'], {
  label: 'VOD Resume',
  description: 'Continues VODs where you left off.',
  start: startVodResume,
});
