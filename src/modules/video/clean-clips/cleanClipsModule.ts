import { defineModule } from '~/modules/moduleDefinition';
import { mountCleanClips } from './mountCleanClips';

export default defineModule('clean-clips', ['Video', 'VODs & Clips'], {
  label: 'Clean Clip Downloader',
  description: 'Download clips without Kick outro and watermark.',
  start: mountCleanClips,
});
