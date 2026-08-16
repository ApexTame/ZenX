import { getModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/database';
import type { ChatMessage } from '~/types/chat';
import type { HighlightUser, HighlightUsersSettings, MessageHighlight } from '~/types/highlight';
import { DefaultZenXAccentColor, normalizeZenXAccentColor } from '~/modules/zenx-accent-color/zenxAccentColor';
import { asRecord } from '~/common/objects';

export const HighlightUsersSettingId = 'highlight-users-settings';
export const DefaultHighlightColor = '#4DA3FF';
export const DefaultMentionColor = '#FFD02F';

export const DefaultHighlightUsersSettings: HighlightUsersSettings = {
  users: [],
  mentionColor: DefaultMentionColor,
  replyColor: null,
  playSound: false,
  highlightReplies: true,
};

export function normalizeHighlightUsername(value: string): string {
  return value.trim().replace(/^@/u, '').toLocaleLowerCase();
}

function readColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[\da-f]{6}$/iu.test(value) ? value : fallback;
}

function normalizeHighlightUsers(value: unknown, fallbackColor: string): HighlightUser[] {
  if (!Array.isArray(value)) return [];
  const users = new Map<string, HighlightUser>();

  value.forEach((item) => {
    const record = asRecord(item);
    const username = normalizeHighlightUsername(typeof record?.username === 'string' ? record.username : '');
    if (!username || users.has(username)) return;
    users.set(username, { username, color: readColor(record?.color, fallbackColor) });
  });

  return [...users.values()];
}

function migrateHighlightUsers(record: Record<string, unknown>): HighlightUser[] {
  const users = normalizeHighlightUsers(record.users, DefaultHighlightColor);
  if (users.length || !Array.isArray(record.usernames)) return users;

  const color = readColor(record.color, DefaultHighlightColor);
  return [...new Set(record.usernames.filter((item): item is string => typeof item === 'string'))]
    .map(normalizeHighlightUsername)
    .filter(Boolean)
    .map((username) => ({ username, color }));
}

export function parseHighlightUsersSettings(value: unknown): HighlightUsersSettings | null {
  if (typeof value !== 'string' || !value.trim()) return null;

  try {
    const record = asRecord(JSON.parse(value));
    if (!record) return null;
    return {
      users: migrateHighlightUsers(record),
      mentionColor: readColor(record.mentionColor, DefaultMentionColor),
      replyColor:
        (record.version === 2 || record.version === 3) && typeof record.replyColor === 'string'
          ? readColor(record.replyColor, DefaultZenXAccentColor)
          : null,
      playSound: record.playSound === true,
      highlightReplies: record.highlightReplies !== false,
    };
  } catch {
    return null;
  }
}

export async function getHighlightUsersSettings(): Promise<HighlightUsersSettings | null> {
  return parseHighlightUsersSettings(await getModuleSetting(HighlightUsersSettingId));
}

export async function saveHighlightUsersSettings(settings: HighlightUsersSettings): Promise<void> {
  await setModuleSetting(HighlightUsersSettingId, JSON.stringify({ version: 3, ...settings }));
}

export async function hasHighlightUsersSettings(): Promise<boolean> {
  return (await getHighlightUsersSettings()) !== null;
}

export function subscribeHighlightUsersSettings(listener: () => void): () => void {
  return subscribeModuleSetting(HighlightUsersSettingId, listener);
}

function mentionsUsername(content: string, username: string): boolean {
  const normalizedUsername = normalizeHighlightUsername(username);
  if (!normalizedUsername) return false;
  const escapedUsername = normalizedUsername.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return new RegExp(`(^|[^a-z0-9_])@?${escapedUsername}(?=$|[^a-z0-9_])`, 'iu').test(content);
}

export function getMessageHighlight(
  message: ChatMessage,
  settings: HighlightUsersSettings | null,
  currentUsername: string | null,
  zenxAccentColor = DefaultZenXAccentColor,
): MessageHighlight | null {
  if (!settings) return null;

  const currentUser = normalizeHighlightUsername(currentUsername ?? '');
  if (settings.highlightReplies && currentUser) {
    if (normalizeHighlightUsername(message.reply?.username ?? '') === currentUser) {
      return { color: settings.replyColor ?? normalizeZenXAccentColor(zenxAccentColor), label: 'Replying To You' };
    }
    if (mentionsUsername(message.content, currentUser)) {
      return { color: settings.mentionColor, label: 'Mentioned You' };
    }
  }

  const sender = normalizeHighlightUsername(message.sender.username);
  const highlightedUser = settings.users.find((user) => user.username === sender);
  return highlightedUser ? { color: highlightedUser.color, label: 'Highlighted User' } : null;
}

export function playHighlightSound(): void {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;

    oscillator.frequency.setValueAtTime(660, now);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.12);
    oscillator.addEventListener('ended', () => void context.close(), { once: true });
  } catch {
    // Audio alerts must never interrupt live chat delivery.
  }
}
