import type { ChatModerationState, ChatReply, KickChatBadge, KickChatBadgeImage, KickChatSender } from '~/types/chat';

export interface UserCardRequest {
  sender: KickChatSender;
  x: number;
  y: number;
}

export interface UserCardProfile {
  profileImageUrl: string | null;
  bannerImageUrl: string | null;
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

export interface UserCardHistoryPage {
  messages: UserCardMessage[];
  cursor: number | null;
}

export type UserCardRole = 'moderator' | 'vip' | 'og';

export interface UserCardRoles {
  moderator: boolean;
  vip: boolean;
  og: boolean;
}

export interface CurrentUser {
  id: number;
  username: string;
  slug: string;
  profileImageUrl: string | null;
}
