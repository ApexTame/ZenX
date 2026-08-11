import type { IconProps } from '~/types/icons';
import type { KickChatBadge } from '~/types/chat';

export interface BadgeComponentProps extends IconProps {
  badge: KickChatBadge;
}

export interface SubscriberBadge {
  id: number;
  months: number;
  imageUrl: string;
}
