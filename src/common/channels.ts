export function normalizeChannelSlug(value: string): string {
  const normalized = value
    .trim()
    .toLocaleLowerCase()
    .replace(/^https?:\/\/(?:www\.)?kick\.com\//u, '');
  return (
    normalized
      .replace(/^@/u, '')
      .split(/[/?#]/u)[0]
      ?.replace(/[^a-z0-9_-]/gu, '') ?? ''
  );
}
