import { useEffect, useState } from 'react';
import {
  DefaultHighlightMessageSettings,
  getHighlightMessageSettings,
  subscribeHighlightMessageSettings,
} from '~/modules/chat/highlight-messages/highlightMessages';
import type { HighlightMessageSettings } from '~/types/highlight';

export function useHighlightMessageSettings(): HighlightMessageSettings {
  const [settings, setSettings] = useState<HighlightMessageSettings>(DefaultHighlightMessageSettings);

  useEffect(() => {
    let active = true;
    const load = (): void => {
      void getHighlightMessageSettings().then((value) => {
        if (active) setSettings(value);
      });
    };

    load();
    const unsubscribe = subscribeHighlightMessageSettings(load);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, []);

  return settings;
}
