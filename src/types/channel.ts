export interface KickChatroom {
  id: number;
  channel_id: number;
  chat_mode: string;
  slow_mode: boolean;
  followers_mode: boolean;
  subscribers_mode: boolean;
  emotes_mode: boolean;
  message_interval: number;
}

export interface KickChannel {
  id: number;
  user_id: number;
  slug: string;
  playback_url?: string | null;
  subscription_enabled?: boolean;
  chatroom: KickChatroom;
  user?: {
    profile_pic?: string | null;
  } | null;
  livestream?: {
    session_title?: string;
  } | null;
}

export interface FollowedChannel {
  channelId?: number;
  categoryName: string;
  channelSlug: string;
  isLive: boolean;
  isReserved?: boolean;
  profilePicture: string;
  sessionTitle: string;
  showViewerCount: boolean;
  username: string;
  viewerCount: number;
}

export interface FollowedChannelsPage {
  channels: FollowedChannel[];
  nextCursor: number | string | null;
}

export type FollowedChannelsRequest = (url: string, init: RequestInit) => Promise<Response>;

export interface SubscriberBadge {
  id: number;
  months: number;
  imageUrl: string;
}
