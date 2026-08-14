import type { CSSProperties } from 'react';
import { resolveSubGifterVariant, type SubGifterVariant } from '~/assets/Icons/subGifterTier';
import type { BadgeComponentProps } from '~/types/badges';

interface BadgeStyle extends CSSProperties {
  '--badge-light': string;
  '--badge-dark': string;
  '--badge-ribbon': string;
}

interface BadgeDefinition {
  shape: string;
  style: BadgeStyle;
}

const BADGE_STYLES: Record<SubGifterVariant, BadgeDefinition> = {
  giftGreen: badgeStyle('gift', '#53FC18', '#32970E'),
  giftTeal: badgeStyle('gift', '#2EFAD1', '#00A18D'),
  giftPurple: badgeStyle('gift', '#DEB2FF', '#BC66FF'),
  giftPink: badgeStyle('gift', '#FBCFD8', '#F2708A'),
  giftOrange: badgeStyle('gift', '#FFD899', '#FF9D00'),
  pillarGreen: badgeStyle('pillar', '#DDFED1', '#53FC18'),
  pillarTeal: badgeStyle('pillar', '#93EBE0', '#00CCB3'),
  crossGreen: badgeStyle('cross', '#DDFED1', '#53FC18'),
  crossTeal: badgeStyle('cross', '#93EBE0', '#00CCB3'),
  crossPurple: badgeStyle('cross', '#DEB2FF', '#BC66FF'),
  crossPink: badgeStyle('cross', '#FBCFD8', '#F2708A'),
  crossOrange: badgeStyle('cross', '#FFD899', '#FF9D00'),
  crestOrangeGreen: badgeStyle('crest', '#FFC466', '#FF9D00', '#53FC18'),
  crestGreenPurple: badgeStyle('crest', '#53FC18', '#32970E', '#BC66FF'),
};

function badgeStyle(shape: string, light: string, dark: string, ribbon = dark): BadgeDefinition {
  return { shape, style: { '--badge-light': light, '--badge-dark': dark, '--badge-ribbon': ribbon } };
}

export function Sprite(): React.JSX.Element {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: 'absolute' }}>
      <symbol id="zenx-sub-gifter-gift" viewBox="0 0 32 32">
        <path d="M22.34 9.5 26 4h-8l-2 3-2-3H6l3.66 5.5H4v5.6h24V9.5h-5.66Z" fill="var(--badge-light)" />
        <path d="M26.08 19.1H5.9v9.4h20.18v-9.4Z" fill="var(--badge-light)" />
        <path d="M26.08 15.1H5.9v4h20.18v-4Z" fill="var(--badge-dark)" />
      </symbol>
      <symbol id="zenx-sub-gifter-pillar" viewBox="0 0 32 32">
        <path d="M30 10H2v18h28V10Z" fill="var(--badge-light)" />
        <path d="M12 10h-2L6 4h8l2 3 2-3h8l-4 6h-2v18h-8V10Z" fill="var(--badge-dark)" />
      </symbol>
      <symbol id="zenx-sub-gifter-cross" viewBox="0 0 32 32">
        <path d="M30 18H2v14h28V18ZM30 8H2v6h28V8Z" fill="var(--badge-light)" />
        <path d="M10 8h2.5v6H4v4h8.5v14h7V18H28v-4h-8.5V8H22l4-6h-8l-2 3-2-3H6l4 6Z" fill="var(--badge-dark)" />
      </symbol>
      <symbol id="zenx-sub-gifter-crest" viewBox="0 0 32 32">
        <path d="M0 6h32v8H0V6Zm0 12h32v14H0V18Z" fill="var(--badge-light)" />
        <path d="M30 14H2v4h28v-4Z" fill="var(--badge-dark)" />
        <path d="M22 6h-2v26h-8V6h2l4-6h8l-4 6Z" fill="var(--badge-ribbon)" />
        <path d="M14 6 16 3l-2-3H6l4 6h4Z" fill="#fff" />
        <path
          d="M3 9 2.14 7.16c0-.18-.3-.28-.3-.28L0 6l1.84-.88.3-.3L3 2.98l.9 1.84c0 .1.1.2.3.3l1.84.78-1.84.88c-.2.08-.3.18-.3.38L3 9Z"
          fill="#fff"
        />
        <path
          d="m30 16-.56-1.22c0-.14-.2-.2-.2-.2L28 14l1.24-.58.2-.2L30 12l.6 1.22s.08.14.2.2l1.2.52-1.2.58c-.14.06-.2.14-.2.26L30 16Z"
          fill="#fff"
        />
      </symbol>
    </svg>
  );
}

export function Badge({ width = 16, height = 16, className, badge }: BadgeComponentProps): React.JSX.Element {
  const variant = resolveSubGifterVariant(badge.count ?? 0);
  const { shape, style } = BADGE_STYLES[variant];

  return (
    <svg viewBox="0 0 32 32" width={width} height={height} className={className} style={style} aria-label={badge.text}>
      <use href={`#zenx-sub-gifter-${shape}`} />
    </svg>
  );
}
