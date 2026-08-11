import type { ChatModerationState, KickChatSender } from '~/types/chat';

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
  banned: boolean;
}

export interface UserCardMessage {
  id: string;
  content: string;
  createdAt: string;
  moderationState?: ChatModerationState;
}

export interface UserCardHistoryPage {
  messages: UserCardMessage[];
  cursor: number | null;
}
