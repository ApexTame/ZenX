import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getKeywordRules, subscribeKeywordRules } from '~/db/chatData';
import {
  getHighlightUsersSettings,
  subscribeHighlightUsersSettings,
} from '~/modules/chat/highlight-users/highlightUsers';
import { getChatPerformanceSettings, subscribeChatPerformance } from '~/store/chatPerformance';
import type { ChatPerformanceSettings } from '~/store/chatPerformance';
import type { EmoteMap } from '~/types/emotes';
import type { HighlightMessageSettings, HighlightUsersSettings } from '~/types/highlight';
import type { KeywordModerationRule } from '~/types/moderation';
import type { CurrentUser } from '~/types/user';
import { useCurrentUser } from '~/composables/useCurrentUser';
import { useLoadedEmotes } from '~/composables/useEmotes';
import { useZenXAccentColor } from '~/composables/useZenXAccentColor';
import { useHighlightMessageSettings } from '~/composables/useHighlightMessageSettings';

export interface ChatSettings {
  accentColor: string;
  currentUser: CurrentUser | null;
  emotes: EmoteMap;
  highlights: HighlightUsersSettings | null;
  messageHighlights: HighlightMessageSettings;
  keywordRules: KeywordModerationRule[];
  performance: ChatPerformanceSettings;
}

export function useChatSettings(): ChatSettings {
  const performance = useSyncExternalStore(
    subscribeChatPerformance,
    getChatPerformanceSettings,
    getChatPerformanceSettings,
  );
  const [highlights, setHighlights] = useState<HighlightUsersSettings | null>(null);
  const [keywordRules, setKeywordRules] = useState<KeywordModerationRule[]>([]);
  const currentUser = useCurrentUser();
  const emotes = useLoadedEmotes();
  const accentColor = useZenXAccentColor();
  const messageHighlights = useHighlightMessageSettings();

  useEffect(() => {
    let active = true;
    const load = (): void => {
      void getHighlightUsersSettings().then((settings) => {
        if (active) setHighlights(settings);
      });
    };

    load();
    const unsubscribe = subscribeHighlightUsersSettings(load);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const load = (): void => {
      void getKeywordRules().then((rules) => {
        if (active) setKeywordRules(rules);
      });
    };

    load();
    const unsubscribe = subscribeKeywordRules(load);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, []);

  return useMemo(
    () => ({ accentColor, currentUser, emotes, highlights, keywordRules, messageHighlights, performance }),
    [accentColor, currentUser, emotes, highlights, keywordRules, messageHighlights, performance],
  );
}
