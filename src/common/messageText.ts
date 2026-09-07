export function normalizeMessageText(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/\bhttps?:\/\//gu, '')
    .replace(/\bwww\./gu, '')
    .replace(/\s+/gu, ' ')
    .replace(/\/+$/gu, '')
    .trim();
}
