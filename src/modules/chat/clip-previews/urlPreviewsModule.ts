import { defineModules, toggle } from '~/modules/moduleDefinition';

export default defineModules(['Chat', 'URL Previews'], {
  'clip-previews': toggle({
    label: 'Kick Clip Previews',
    description: 'Shows a thumbnail and details under Kick clip links.',
  }),
  'twitch-clip-previews': toggle({
    label: 'Twitch Clip Previews',
    description: 'Shows a thumbnail and details under Twitch clip links.',
  }),
  'youtube-url-previews': toggle({
    label: 'YouTube URL Previews',
    description: 'Show preview cards for YouTube links in chat.',
  }),
});
