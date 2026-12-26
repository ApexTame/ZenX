import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';

export const adaptiveSpeedStrengthSettingId = 'adaptive-speed-strength';
export const defaultAdaptiveSpeedStrength = 1.25;

function normalizeAdaptiveSpeedStrength(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1.25 && value <= 2
    ? Math.round(value * 100) / 100
    : defaultAdaptiveSpeedStrength;
}

export function watchAdaptiveSpeedStrength() {
  let value = normalizeAdaptiveSpeedStrength(readModuleSetting(adaptiveSpeedStrengthSettingId));
  const stopStrength = subscribeModuleSetting(adaptiveSpeedStrengthSettingId, (next) => {
    value = normalizeAdaptiveSpeedStrength(next);
  });
  return { strength: () => value, stopStrength };
}
