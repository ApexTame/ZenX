import type { ChatMessage, KickChatSender } from '~/types/chat';
import type { SeventvEmoteUpdate } from '~/types/emotes';

export interface PusherEnvelope {
  event: string;
  channel?: string;
  data?: unknown;
}

export interface PusherEvent {
  name: string;
  data: unknown;
}

export type ChatEvent =
  | { kind: 'sub'; id: string; username: string; months: number }
  | { kind: 'celebration'; id: string; username: string; months: number; message: string; sender: KickChatSender }
  | { kind: 'gift'; id: string; username: string; count: number; total: number; recipients: string[] }
  | { kind: 'raid'; id: string; username: string; viewers: number }
  | { kind: 'ban'; id: string; username: string; moderator: string }
  | { kind: 'unban'; id: string; username: string; moderator: string }
  | { kind: 'timeout'; id: string; username: string; moderator: string; duration: number }
  | { kind: 'untimeout'; id: string; username: string; moderator: string }
  | { kind: 'clear-prevented'; id: string }
  | {
      kind: 'kicks';
      id: string;
      username: string;
      usernameColor: string;
      giftName: string;
      amount: number;
      message: string;
      giftId: string;
      giftType: string;
      tier: string;
      pinnedTimeSeconds: number;
    }
  | { kind: 'reward'; id: string; username: string; title: string; input: string; color: string }
  | ({ kind: 'seventv-emote' } & SeventvEmoteUpdate);

export type ChatFeedItem =
  { kind: 'message'; id: string; message: ChatMessage } | { kind: 'event'; id: string; event: ChatEvent };
