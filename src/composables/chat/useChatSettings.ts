import { useEffect, useMemo, useState } from 'react';
import { getKeywordRules, subscribeKeywordRules } from '~/db/chatData';
import { normalizeZenXAccentColor } from '~/modules/appearance/zenx-accent-color/zenxAccentColor';
import {
  DefaultHighlightMessageSettings,
  HighlightMessagesSettingId,
  parseHighlightMessageSettings,
} from '~/modules/chat/highlight-messages/highlightMessages';
import {
  getHighlightUsersSettings,
  subscribeHighlightUsersSettings,
} from '~/modules/chat/highlight-users/highlightUsers';
import type { EmoteMap } from '~/types/emotes';
import type { HighlightMessageSettings, HighlightUsersSettings } from '~/types/highlight';
import type { KeywordModerationRule } from '~/types/moderation';
import type { CurrentUser } from '~/types/user';
import { useCurrentUser } from '~/composables/useCurrentUser';
import { useLoadedEmotes } from '~/composables/useEmotes';
import { useModuleSetting, useNumberSetting } from '~/composables/useModuleSetting';

export interface ChatPerformanceSettings {
  catchUpDuration: number;
  messageDelay: number;
  historyLimit: number;
}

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
  const catchUpDuration = useNumberSetting('chat-catch-up', 0, 0, 1_000);
  const messageDelay = useNumberSetting('new-message-delay', 0, 0, 1_000);
  const historyLimit = Math.round(useNumberSetting('chat-history-size', 250, 50, 1_000));
  const [highlights, setHighlights] = useState<HighlightUsersSettings | null>(null);
  const [keywordRules, setKeywordRules] = useState<KeywordModerationRule[]>([]);
  const currentUser = useCurrentUser();
  const emotes = useLoadedEmotes();
  const accentColor = normalizeZenXAccentColor(useModuleSetting('zenx-accent-color'));
  const storedMessageHighlights = useModuleSetting(HighlightMessagesSettingId);
  const messageHighlights = useMemo(
    () => parseHighlightMessageSettings(storedMessageHighlights) ?? DefaultHighlightMessageSettings,
    [storedMessageHighlights],
  );
  const performance = useMemo(
    () => ({ catchUpDuration, messageDelay, historyLimit }),
    [catchUpDuration, historyLimit, messageDelay],
  );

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
