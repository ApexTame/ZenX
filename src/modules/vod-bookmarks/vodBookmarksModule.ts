import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startVodBookmarks } from '~/modules/vod-bookmarks/vodBookmarks';

export const ModuleId = 'vod-bookmarks';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'VODs'],
  label: 'VOD Bookmarks',
  description: 'Bookmarks live moments and marks them in the VOD.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startVodBookmarks() : undefined),
});
