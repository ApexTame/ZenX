const FontSizePattern = /^(?:\d+(?:\.\d+)?|\.\d+)$/u;

export function normalizeChatFontSize(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  if (!normalized || !FontSizePattern.test(normalized)) return null;
  return `${normalized}px`;
}
