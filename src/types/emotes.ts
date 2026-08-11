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
  avatarUrl?: string;
  subscriberOnly?: boolean;
  locked?: boolean;
}

export interface EmoteSet {
  key: string;
  name: string;
  avatarUrl?: string;
  emotes: ChatEmote[];
}

export type EmoteMap = Map<string, ChatEmote>;
