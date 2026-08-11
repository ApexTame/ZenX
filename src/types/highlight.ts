export interface HighlightUser {
  username: string;
  color: string;
}

export interface HighlightUsersSettings {
  users: HighlightUser[];
  mentionColor: string;
  replyColor: string | null;
  playSound: boolean;
  highlightReplies: boolean;
}

export interface MessageHighlight {
  color: string;
  label: 'Highlighted user' | 'Mentioned you' | 'Replying to you';
}
