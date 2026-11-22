import { useMemo } from 'react';
import { useModuleSetting } from '~/composables/useModuleSetting';
import {
  BlockedContentSettingId,
  createBlockedContentMatcher,
  parseBlockedContentSettings,
} from '~/modules/chat/blocked-content/blockedContent';
import type { EmoteMap } from '~/types/emotes';

export function useBlockedContent(emotes: EmoteMap) {
  const stored = useModuleSetting(BlockedContentSettingId);
  return useMemo(() => createBlockedContentMatcher(parseBlockedContentSettings(stored), emotes), [stored, emotes]);
}
