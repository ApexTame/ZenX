export function normalizeChatUsername(value: string): string {
  return value.trim().replace(/^@/u, '').toLowerCase();
}

export function messageMentionsUsername(content: string, username: string): boolean {
  const normalizedUsername = normalizeChatUsername(username);
  if (!normalizedUsername) return false;

  const escapedUsername = normalizedUsername.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return new RegExp(String.raw`(^|[^\p{L}\p{N}_-])@?${escapedUsername}(?=$|[^\p{L}\p{N}_-])`, 'iu').test(content);
}
