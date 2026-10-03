export function normalizeFollowedChannelSlug(value: string): string {
  return value
    .trim()
    .replace(/^\/+|\/+$/gu, '')
    .toLocaleLowerCase();
}

export function matchesFollowedChannel(name: string, slug: string, query: string): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return true;

  return (
    name.toLocaleLowerCase().includes(normalizedQuery) || normalizeFollowedChannelSlug(slug).includes(normalizedQuery)
  );
}
