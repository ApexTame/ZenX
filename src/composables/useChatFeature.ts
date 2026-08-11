import { useCallback, useSyncExternalStore } from 'react';
import { getChatFeature, subscribeChatFeature } from '~/store/chatFeatures';
import type { ChatFeature } from '~/store/chatFeatures';

export function useChatFeature(feature: ChatFeature): boolean {
  const subscribe = useCallback(
    (listener: () => void): (() => void) => subscribeChatFeature(feature, listener),
    [feature],
  );
  const getSnapshot = useCallback((): boolean => getChatFeature(feature), [feature]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
