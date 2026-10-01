export type SettingValue = boolean | number | string;

export function isSettingValue(value: unknown): value is SettingValue {
  return (
    typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
  );
}

export function parseSettingValues(value: unknown): Record<string, SettingValue> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.some(([id, setting]) => !id || id.startsWith('__') || !isSettingValue(setting))) return null;
  return Object.fromEntries(entries) as Record<string, SettingValue>;
}

export const FavoriteEmotesSettingId = 'emote-menu-favorites';

export function parseFavoriteEmotes(value: unknown): string[] {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return [];
    }
  }
  return Array.isArray(value)
    ? [...new Set(value.filter((key): key is string => typeof key === 'string' && key.length > 0))]
    : [];
}
