export type EmoteProvider = 'kick' | 'seventv';
export type EmoteScope = 'channel' | 'global' | 'other-channel';
export type EmoteFilter = 'all' | 'channel' | 'seventv' | 'other';

export interface ChatEmote {
  id: string;
  name: string;
  imageUrl: string;
  provider: EmoteProvider;
  scope: EmoteScope;
  setName: string;
  zeroWidth?: boolean;
  avatarUrl?: string;
  subscriberOnly?: boolean;
  locked?: boolean;
}

export interface EmoteLoadResult {
  emotes: ChatEmote[];
  seventvSetId: string | null;
}

export interface EmoteCacheRecord extends EmoteLoadResult {
  key: string;
  updatedAt: number;
}

export interface SeventvEmoteUpdate {
  id: string;
  channelSlug: string;
  action: 'added' | 'removed';
  actor: string | null;
  emote: ChatEmote;
}

export interface EmoteSet {
  key: string;
  name: string;
  avatarUrl?: string;
  emotes: ChatEmote[];
}

export type EmoteMap = Map<string, ChatEmote>;
