import type { SVGProps } from 'react';
import type { KickChatBadge } from '~/types/chat';

export type IconProps = SVGProps<SVGSVGElement>;

export interface BadgeComponentProps extends IconProps {
  badge: KickChatBadge;
}
