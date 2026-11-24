import type { SVGProps } from 'react';
import type { KickChatBadge } from '~/types/chat';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'height' | 'width'> {
  size?: number | string;
  width?: number | string;
  height?: number | string;
  title?: string;
}

export interface BadgeComponentProps extends IconProps {
  badge: KickChatBadge;
}
