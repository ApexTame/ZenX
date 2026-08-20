import { setRootAppearanceVariable } from '~/store/rootAppearance';

export const DefaultZenXAccentColor = '#FF3131';

export function normalizeZenXAccentColor(value: unknown): string {
  return typeof value === 'string' && /^#[\da-f]{6}$/iu.test(value.trim())
    ? value.trim().toUpperCase()
    : DefaultZenXAccentColor;
}

export function applyZenXAccentColor(value: string): void {
  const color = normalizeZenXAccentColor(value);
  setRootAppearanceVariable('--ZenX-primary', color);
}
