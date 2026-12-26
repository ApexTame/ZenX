import type { ChatAutoModeration, ChatMessage, ChatModerationState, KickChatSender } from '~/types/chat';
import type { SeventvEmoteUpdate } from '~/types/emotes';

export interface RealtimeEvent {
  name: string;
  data: unknown;
  message?: ChatMessage;
  replacesMessageId?: string;
}

export type ChatEvent =
  | { kind: 'system'; id: string; text: string }
  | { kind: 'sub'; id: string; username: string; months: number }
  | { kind: 'celebration'; id: string; username: string; months: number; message: string; sender: KickChatSender }
  | { kind: 'gift'; id: string; username: string; count: number; total: number | null; recipients: string[] }
  | { kind: 'raid'; id: string; username: string; viewers: number }
  | { kind: 'ban'; id: string; username: string; moderator: string }
  | { kind: 'unban'; id: string; username: string; moderator: string }
  | { kind: 'timeout'; id: string; username: string; moderator: string; duration: number }
  | { kind: 'untimeout'; id: string; username: string; moderator: string }
  | { kind: 'clear-prevented'; id: string }
  | {
      kind: 'kicks';
      id: string;
      createdAt: string;
      messageId?: string;
      moderationState?: ChatModerationState;
      moderationActive?: boolean;
      username: string;
      usernameColor: string;
      sender?: KickChatSender;
      giftName: string;
      amount: number;
      message: string;
      giftId: string;
      giftType: string;
      tier: string;
      pinnedTimeSeconds: number;
    }
  | { kind: 'reward'; id: string; redemptionId: string; username: string; title: string; input: string; color: string }
  | ({ kind: 'seventv-emote' } & SeventvEmoteUpdate);

export type ChatFeedItem =
  { kind: 'message'; id: string; message: ChatMessage } | { kind: 'event'; id: string; event: ChatEvent };

export type ChatModerationAction = { receivedAt: number } & (
  | (Extract<ChatEvent, { kind: 'ban' | 'timeout' }> & { message: ChatMessage | null })
  | Extract<ChatEvent, { kind: 'unban' | 'untimeout' }>
  | {
      kind: 'deleted';
      id: string;
      messageId: string;
      message: ChatMessage | null;
      autoModeration?: ChatAutoModeration;
    }
  | { kind: 'clear'; id: string; prevented: boolean }
);
