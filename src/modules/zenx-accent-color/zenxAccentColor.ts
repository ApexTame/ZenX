export const DefaultZenXAccentColor = '#FF3131';

export function normalizeZenXAccentColor(value: unknown): string {
  return typeof value === 'string' && /^#[\da-f]{6}$/iu.test(value.trim())
    ? value.trim().toUpperCase()
    : DefaultZenXAccentColor;
}

export function applyZenXAccentColor(value: string): () => void {
  const color = normalizeZenXAccentColor(value);
  document.body.style.setProperty('--ZenX-primary', color);

  return (): void => {
    document.body.style.removeProperty('--ZenX-primary');
  };
}
