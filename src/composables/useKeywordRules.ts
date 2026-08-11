import { useEffect, useState } from 'react';
import { getKeywordRules, subscribeKeywordRules } from '~/db/database';
import type { KeywordModerationRule } from '~/types/moderation';

export function useKeywordRules(): KeywordModerationRule[] {
  const [rules, setRules] = useState<KeywordModerationRule[]>([]);

  useEffect(() => {
    let active = true;

    const load = (): void => {
      void getKeywordRules().then((nextRules) => {
        if (active) setRules(nextRules);
      });
    };

    load();
    const unsubscribe = subscribeKeywordRules(load);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, []);

  return rules;
}
