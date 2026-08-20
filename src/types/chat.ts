export interface KickChatBadge {
  type: string;
  text: string;
  count?: number;
}

export interface KickChatBadgeImage {
  name: string;
  badge_type: string;
  image_url: string;
  metadata?: Record<string, unknown>;
  selected?: boolean;
}

export interface KickChatSender {
  id: number;
  username: string;
  slug: string;
  identity: {
    color: string;
    badges: KickChatBadge[];
    badges_v2?: KickChatBadgeImage[];
  };
}

export interface KickChatMessageResponse {
  id: string;
  chat_id: number;
  user_id: number;
  content: string;
  type: string;
  metadata: unknown;
  created_at: string;
  thread_parent_id: string | null;
  sender: KickChatSender | null;
}

export interface KickChatHistoryResponse {
  data?: {
    messages?: KickChatMessageResponse[];
    cursor?: string | null;
  };
}

export interface ChatReply {
  username: string;
  content: string;
}

export type MentionClickHandler = (username: string, x: number, y: number) => void;

export interface ReplyTarget {
  messageId: string;
  userId: number;
  username: string;
  content: string;
  createdAt: string;
  color: string;
}

export type ChatModerationState = 'deleted' | 'banned' | 'timedout';
export type ChatConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export interface ChatAutoModeration {
  rules: string[];
}

export interface ChatMessage {
  id: string;
  content: string;
  createdAt: string;
  sender: KickChatSender;
  reply: ChatReply | null;
  moderationState?: ChatModerationState;
  moderationActive?: boolean;
  autoModeration?: ChatAutoModeration;
  keywordMatch?: {
    ruleId: string;
    label: string;
  };
}
