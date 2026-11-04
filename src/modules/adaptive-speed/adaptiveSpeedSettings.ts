export const adaptiveSpeedStrengthSettingId = 'adaptive-speed-strength';
export const defaultAdaptiveSpeedStrength = 1.25;

export function normalizeAdaptiveSpeedStrength(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1.25 && value <= 2
    ? Math.round(value * 100) / 100
    : defaultAdaptiveSpeedStrength;
}
