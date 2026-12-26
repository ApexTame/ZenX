import type { ChatModerationState, ChatReply, KickChatBadge, KickChatBadgeImage, KickChatSender } from '~/types/chat';

export interface UserCardRequest {
  sender: KickChatSender;
  x: number;
  y: number;
}

export interface UserCardProfile {
  profileImageUrl: string | null;
  accountCreatedAt: string | null;
  followedAt: string | null;
  subscribedAt: string | null;
  monthsSubscribed: number | null;
  isSubscribed: boolean | null;
  isLive: boolean;
  banned: boolean;
  badges?: KickChatBadge[];
  badgesV2?: KickChatBadgeImage[];
}

export interface UserCardMessage {
  id: string;
  content: string;
  createdAt: string;
  sender?: KickChatSender;
  reply?: ChatReply | null;
  moderationState?: ChatModerationState;
  moderationActive?: boolean;
  session?: boolean;
}

export type UserCardRole = 'moderator' | 'vip' | 'og';

export type UserCardRoles = Record<UserCardRole, boolean>;

export interface CurrentUser {
  id: number;
  username: string;
  slug: string;
  profileImageUrl: string | null;
}
