import { useSyncExternalStore } from 'react';
import { getChatPerformanceSettings, subscribeChatPerformance } from '~/store/chatPerformance';
import type { ChatPerformanceSettings } from '~/store/chatPerformance';

export function useChatPerformance(): ChatPerformanceSettings {
  return useSyncExternalStore(subscribeChatPerformance, getChatPerformanceSettings, getChatPerformanceSettings);
}
