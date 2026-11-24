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

export interface SubscriberBadge {
  id: number;
  months: number;
  imageUrl: string;
}
