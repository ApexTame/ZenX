import { createContext, useContext, useSyncExternalStore } from 'react';
import type { useChatSession } from '~/composables/chat/useChatSession';
import type { KickChatActions } from '~/common/chat/kickChatActions';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { TimestampSettings } from '~/store/timestamps';
import { formatLocaleNumber } from '~/common/locale';
import type { ChatMessage, KickChatSender, MentionClickHandler } from '~/types/chat';
import type { ChatEvent } from '~/types/events';
import type { KicksAppearanceSettings } from '~/modules/chat/kicks-appearance/kicksAppearance';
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
  delegatedTooltips: boolean;
  kicks?: KicksAppearanceSettings;
  usernamePaints: boolean;
  sevenTvBadges: boolean;
  showAllBadges: boolean;
  dragToModerate: boolean;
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

export function useChatDisplay(): ChatDisplayConfig {
  const display = useContext(ChatDisplayContext);
  if (!display) throw new Error('Chat display settings are unavailable outside ChatApp.');
  return display;
}

export function useChatItems(timeline: ChatTimeline) {
  return useSyncExternalStore(timeline.subscribe, timeline.getItems);
}

export function getKicksMessage(
  event: Extract<ChatEvent, { kind: 'kicks' }>,
  sender: KickChatSender | null | undefined = event.sender,
): ChatMessage {
  return {
    id: event.messageId ?? event.id,
    content: `sent ${formatLocaleNumber(event.amount)} KICKs${event.message ? ` — ${event.message}` : ''}`,
    createdAt: event.createdAt,
    sender: {
      id: sender?.id ?? 0,
      username: sender?.username ?? event.username,
      slug: sender?.slug ?? event.username.toLocaleLowerCase(),
      identity: {
        ...sender?.identity,
        color: event.usernameColor || sender?.identity.color || '#ffffff',
        badges: sender?.identity.badges ?? [],
      },
    },
    reply: null,
    moderationState: event.moderationState,
    moderationActive: event.moderationActive,
  };
}

export function useFirstLiveMessageId(timeline: ChatTimeline): string | null {
  return useSyncExternalStore(timeline.subscribe, timeline.getFirstLiveMessageId);
}
