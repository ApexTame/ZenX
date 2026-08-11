export type SubGifterVariant =
  | 'giftGreen'
  | 'giftTeal'
  | 'giftPurple'
  | 'giftPink'
  | 'giftOrange'
  | 'pillarGreen'
  | 'pillarTeal'
  | 'crossGreen'
  | 'crossTeal'
  | 'crossPurple'
  | 'crossPink'
  | 'crossOrange'
  | 'crestOrangeGreen'
  | 'crestGreenPurple';

interface GifterTier {
  minCount: number;
  variant: SubGifterVariant;
}

const GIFTER_TIERS: GifterTier[] = [
  { minCount: 1400, variant: 'crestOrangeGreen' },
  { minCount: 950, variant: 'crestGreenPurple' },
  { minCount: 700, variant: 'crossOrange' },
  { minCount: 650, variant: 'crossPink' },
  { minCount: 620, variant: 'crossPurple' },
  { minCount: 580, variant: 'crossTeal' },
  { minCount: 500, variant: 'crossGreen' },
  { minCount: 150, variant: 'pillarTeal' },
  { minCount: 100, variant: 'pillarGreen' },
  { minCount: 50, variant: 'giftOrange' },
  { minCount: 25, variant: 'giftPink' },
  { minCount: 10, variant: 'giftPurple' },
  { minCount: 5, variant: 'giftTeal' },
  { minCount: 1, variant: 'giftGreen' },
  { minCount: 0, variant: 'giftOrange' },
];

export function normalizeSubGiftCount(count?: number): number {
  return Number.isFinite(count) ? Math.max(0, Math.trunc(count!)) : 0;
}

export function resolveSubGifterVariant(count: number): SubGifterVariant {
  return GIFTER_TIERS.find((tier) => count >= tier.minCount)!.variant;
}
