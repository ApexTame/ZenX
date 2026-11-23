export interface KickClipPreview {
  id: string;
  title: string;
  creator: string;
  thumbnailUrl: string;
}

export interface KickClipSource {
  channelName: string;
  title: string;
  url: string;
  duration: number;
}

export interface TwitchClipPreview {
  slug: string;
  title: string;
  broadcaster: string | null;
  creator: string | null;
  thumbnailUrl: string;
}
