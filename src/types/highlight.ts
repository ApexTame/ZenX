export interface HighlightUser {
  username: string;
  color: string;
}

export interface HighlightUsersSettings {
  users: HighlightUser[];
  mentionColor: string;
  replyColor: string | null;
  highlightReplies: boolean;
  highlightSelf: boolean;
}

type HighlightMessageRole =
  'staff' | 'broadcaster' | 'verified' | 'bot' | 'moderator' | 'vip' | 'founder' | 'og' | 'subgifter' | 'subscriber';

export type HighlightMessageSettings = Record<HighlightMessageRole, boolean>;

export interface MessageHighlight {
  color: string;
  label: 'Mentioned You' | 'Replying To You' | `${string} Sent a Message`;
}
