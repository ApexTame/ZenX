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

export type HighlightMessageRole =
  'staff' | 'broadcaster' | 'verified' | 'bot' | 'moderator' | 'vip' | 'founder' | 'og' | 'subgifter' | 'subscriber';

export type HighlightMessageSettings = Record<HighlightMessageRole, boolean>;

export interface HighlightMessageRoleDefinition {
  id: HighlightMessageRole;
  label: string;
  description: string;
  badgeKeys: string[];
  color: string;
}

export interface MessageHighlight {
  color: string;
  label: 'Mentioned You' | 'Replying To You' | `${string} Sent a Message`;
}
