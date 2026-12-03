import type { CSSProperties } from 'react';
import type { BadgeComponentProps } from '~/types/icons';

type SubGifterShape = 'gift' | 'pillar' | 'cross' | 'ribbon' | 'crest';

interface BadgeStyle extends CSSProperties {
  '--badge-light': string;
  '--badge-dark': string;
  '--badge-ribbon': string;
}

interface SubGifterTier {
  minCount: number;
  shape: SubGifterShape;
  style: BadgeStyle;
}

function tier(minCount: number, shape: SubGifterShape, light: string, dark: string, ribbon = dark): SubGifterTier {
  return {
    minCount,
    shape,
    style: { '--badge-light': light, '--badge-dark': dark, '--badge-ribbon': ribbon },
  };
}

// Ordered descending so `.find()` resolves the highest matching Kick milestone.
const SUB_GIFTER_TIERS: readonly SubGifterTier[] = [
  tier(5000, 'crest', '#ffc466', '#ff9d00', '#53fc18'),
  tier(4000, 'crest', '#f2708a', '#e9113c', '#53fc18'),
  tier(3000, 'crest', '#deb2ff', '#bc66ff', '#1475e1'),
  tier(2000, 'crest', '#00ccb3', '#00a18d', '#f2708a'),
  tier(1000, 'crest', '#53fc18', '#32970e', '#bc66ff'),
  tier(950, 'ribbon', '#ffc466', '#ff9d00', '#00ad93'),
  tier(900, 'ribbon', '#f2708a', '#e9113c', '#31d6c2'),
  tier(850, 'ribbon', '#deb2ff', '#bc66ff', '#1475e1'),
  tier(800, 'ribbon', '#93ebe0', '#31d6c2', '#f2708a'),
  tier(750, 'ribbon', '#53fc18', '#32970e', '#bc66ff'),
  tier(700, 'cross', '#ffd899', '#ff9d00'),
  tier(650, 'cross', '#fbcfd8', '#f2708a'),
  tier(600, 'cross', '#deb2ff', '#bc66ff'),
  tier(550, 'cross', '#93ebe0', '#00ccb3'),
  tier(500, 'cross', '#ddfed1', '#53fc18'),
  tier(450, 'pillar', '#53fc18', '#fbc900'),
  tier(400, 'pillar', '#53fc18', '#bc66ff'),
  tier(350, 'pillar', '#ffd899', '#ff9d00'),
  tier(300, 'pillar', '#fbcfd8', '#f2708a'),
  tier(250, 'pillar', '#deb2ff', '#bc66ff'),
  tier(200, 'pillar', '#b9d6f6', '#72aced'),
  tier(150, 'pillar', '#93ebe0', '#00ccb3'),
  tier(100, 'pillar', '#ddfed1', '#53fc18'),
  tier(50, 'gift', '#ffd899', '#ff9d00'),
  tier(25, 'gift', '#fbcfd8', '#f2708a'),
  tier(10, 'gift', '#deb2ff', '#bc66ff'),
  tier(5, 'gift', '#2efad1', '#00a18d'),
  tier(1, 'gift', '#53fc18', '#32970e'),
];

const DEFAULT_SUB_GIFTER_TIER = SUB_GIFTER_TIERS.at(-1)!;

function resolveSubGifterTier(count: number): SubGifterTier {
  return SUB_GIFTER_TIERS.find((entry) => count >= entry.minCount) ?? DEFAULT_SUB_GIFTER_TIER;
}

export function Sprite(): React.JSX.Element {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: 'absolute' }}>
      <symbol id="zenx-sub-gifter-gift" viewBox="0 0 20 20">
        <path
          d="m13.57 6.2 2.05-3.1h-4.5L10 4.8 8.88 3.1h-4.5l2.05 3.1H3.25v3.15h13.5V6.2zm2.1 5.4H4.32v5.3h11.35z"
          fill="var(--badge-light)"
        />
        <path d="M15.67 9.35H4.32v2.25h11.35z" fill="var(--badge-dark)" />
      </symbol>
      <symbol id="zenx-sub-gifter-pillar" viewBox="0 0 20 20">
        <path d="M17.88 6.63H2.13v10.12h15.75z" fill="var(--badge-light)" />
        <path
          d="M7.75 6.63H6.63L4.38 3.25h4.5L10 4.94l1.13-1.69h4.5l-2.26 3.38h-1.12v10.12h-4.5z"
          fill="var(--badge-dark)"
        />
      </symbol>
      <symbol id="zenx-sub-gifter-cross" viewBox="0 0 20 20">
        <path d="M17.88 10.56H2.13v7.88h15.75zm0-5.62H2.13V8.3h15.75z" fill="var(--badge-light)" />
        <path
          d="M6.63 4.94h1.4V8.3H3.25v2.25h4.78v7.88h3.94v-7.88h4.78V8.31h-4.78V4.94h1.4l2.26-3.38h-4.5L10 3.25 8.88 1.56h-4.5z"
          fill="var(--badge-dark)"
        />
      </symbol>
      <symbol id="zenx-sub-gifter-ribbon" viewBox="0 0 20 20">
        <path d="M1 4.38h18v3.37H1zM2.13 10h15.75v9H2.13z" fill="var(--badge-light)" />
        <path d="M17.88 7.75H2.13V10h15.75z" fill="var(--badge-dark)" />
        <path d="M8.88 4.38 10 2.68 8.88 1h-4.5l2.25 3.38z" fill="var(--badge-light)" />
        <path d="M13.38 4.38h-1.13V19h-4.5V4.38h1.13L11.12 1h4.5z" fill="var(--badge-ribbon)" />
      </symbol>
      <symbol id="zenx-sub-gifter-crest" viewBox="0 0 20 20">
        <path d="M1.01 4.38H19v4.5H1.01zm0 6.75H19V19H1.01z" fill="var(--badge-light)" />
        <path d="M17.88 8.88H2.14v2.24h15.74z" fill="var(--badge-dark)" />
        <path d="M13.38 4.38h-1.13V19h-4.5V4.38h1.13L11.13 1h4.5z" fill="var(--badge-ribbon)" />
        <path
          d="m8.88 4.38 1.13-1.7L8.88 1h-4.5l2.25 3.38zM2.7 6.06l-.5-1.03c0-.1-.17-.16-.17-.16L1 4.37l1.03-.49.17-.17.5-1.03.5 1.03q0 .08.16.17l1.04.44-1.04.5q-.17.05-.17.2zM17.88 10l-.33-.69c0-.08-.11-.1-.11-.1l-.69-.34.69-.32.11-.11.33-.69.32.69s.05.08.11.1l.69.3-.69.33q-.1.05-.1.14z"
          fill="#fff"
        />
      </symbol>
    </svg>
  );
}

export function Badge({ width = 16, height = 16, className, badge }: BadgeComponentProps): React.JSX.Element {
  const count = badge.count ?? Number(badge.text.match(/\d+/u)?.[0]);
  const { shape, style } = resolveSubGifterTier(count);

  return (
    <svg viewBox="0 0 20 20" width={width} height={height} className={className} style={style} aria-label={badge.text}>
      <use href={`#zenx-sub-gifter-${shape}`} />
    </svg>
  );
}
