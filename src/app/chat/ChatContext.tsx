import { createContext, useContext, useSyncExternalStore } from 'react';
import type { useChatSession } from '~/composables/chat/useChatSession';
import type { KickChatActions } from '~/common/chat/kickChatHook';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { TimestampSettings } from '~/store/timestamps';
import type { MentionClickHandler } from '~/types/chat';
import type { UserCardRequest } from '~/types/user';

export interface ChatContextValue extends ReturnType<typeof useChatSession> {
  chatActions: KickChatActions;
  host: HTMLElement;
  isVod: boolean;
}

export interface ChatInteractions {
  onUserClick: (request: UserCardRequest | null) => void;
  onMentionClick: MentionClickHandler;
}

export interface ChatDisplayConfig {
  timestamps: TimestampSettings;
  replayStartedAt?: number;
  allBadges: boolean;
  sevenTvBadges: boolean;
  sevenTvUsernamePaints: boolean;
  emoteTooltipImages: boolean;
  inlineAutoMod: boolean;
  inlineModeration: boolean;
  clipPreviews: boolean;
  dragToModerate: boolean;
  moderationEvents: boolean;
  delegatedTooltips: boolean;
}

export const ChatContext = createContext<ChatContextValue | null>(null);
export const ChatInteractionsContext = createContext<ChatInteractions | null>(null);
export const ChatDisplayContext = createContext<ChatDisplayConfig | null>(null);

export function useChatContext(): ChatContextValue {
  const context = useContext(ChatContext);
  if (!context) throw new Error('Chat must be rendered inside ChatContext.');
  return context;
}

export function useChatInteractions(): ChatInteractions {
  const context = useContext(ChatInteractionsContext);
  if (!context) throw new Error('Chat interactions are unavailable outside ChatApp.');
  return context;
}

export function useOptionalChatDisplay(): ChatDisplayConfig | null {
  return useContext(ChatDisplayContext);
}

export function useChatItems(timeline: ChatTimeline) {
  return useSyncExternalStore(timeline.subscribe, timeline.getItems, timeline.getItems);
}

export function useFirstLiveMessageId(timeline: ChatTimeline): string | null {
  return useSyncExternalStore(timeline.subscribe, timeline.getFirstLiveMessageId, timeline.getFirstLiveMessageId);
}
