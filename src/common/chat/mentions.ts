export function normalizeChatUsername(value: string): string {
  return value.trim().replace(/^@/u, '').toLocaleLowerCase();
}

export function messageMentionsUsername(content: string, username: string): boolean {
  const normalizedUsername = normalizeChatUsername(username);
  if (!normalizedUsername) return false;

  const escapedUsername = normalizedUsername.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return new RegExp(`(^|[^a-z0-9_])@?${escapedUsername}(?=$|[^a-z0-9_])`, 'iu').test(content);
}
