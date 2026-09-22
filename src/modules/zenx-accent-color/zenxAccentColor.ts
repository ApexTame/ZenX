import { normalizeHexColor } from '~/common/color';
import { setRootAppearanceVariable } from '~/store/rootAppearance';

export const DefaultZenXAccentColor = '#FF3131';

export function normalizeZenXAccentColor(value: unknown): string {
  return typeof value === 'string' ? (normalizeHexColor(value) ?? DefaultZenXAccentColor) : DefaultZenXAccentColor;
}

export function applyZenXAccentColor(value: string): void {
  const color = normalizeZenXAccentColor(value);
  setRootAppearanceVariable('--ZenX-primary', color);
}
