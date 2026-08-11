import type { CSSProperties } from 'react';
import { resolveSubGifterVariant, type SubGifterVariant } from '~/assets/Icons/subGifterTier';
import type { BadgeComponentProps } from '~/types/badges';
import spriteMarkup from '~/assets/Icons/Kick/Badges/SubGifterBadges.svg?raw';

const SYMBOL_MARKUP = spriteMarkup.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

interface BadgeStyle extends CSSProperties {
  '--badge-light': string;
  '--badge-dark': string;
  '--badge-ribbon': string;
}

const BADGE_STYLES: Record<SubGifterVariant, { shape: string; style: BadgeStyle }> = {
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

function badgeStyle(shape: string, light: string, dark: string, ribbon = dark) {
  return { shape, style: { '--badge-light': light, '--badge-dark': dark, '--badge-ribbon': ribbon } };
}

export function Sprite(): React.JSX.Element {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="0"
      height="0"
      style={{ position: 'absolute' }}
      dangerouslySetInnerHTML={{ __html: SYMBOL_MARKUP }}
    />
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
