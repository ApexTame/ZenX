import { messageMentionsUsername } from '~/common/chat/mentions';
import { normalizeHexColor } from '~/common/color';
import { asRecord } from '~/common/objects';
import { getModuleSetting, saveModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import {
  DefaultZenXAccentColor,
  normalizeZenXAccentColor,
} from '~/modules/appearance/zenx-accent-color/zenxAccentColor';
import type { ChatMessage } from '~/types/chat';
import type { HighlightUser, HighlightUsersSettings, MessageHighlight } from '~/types/highlight';

export const HighlightUsersSettingId = 'highlight-users-settings';
export const HighlightRepliesSettingId = 'highlight-replies';
export const HighlightSelfSettingId = 'highlight-yourself';
export const MentionColorSettingId = 'mention-color';
export const ReplyColorSettingId = 'reply-color';
export const DefaultHighlightColor = '#4DA3FF';
export const DefaultMentionColor = '#FFD02F';

export const DefaultHighlightUsersSettings: HighlightUsersSettings = {
  users: [],
  mentionColor: DefaultMentionColor,
  replyColor: null,
  highlightReplies: true,
  highlightSelf: false,
};

export function normalizeHighlightUsername(value: string): string {
  return value.trim().replace(/^@/u, '').toLocaleLowerCase();
}

function readColor(value: unknown, fallback: string): string {
  return typeof value === 'string' ? (normalizeHexColor(value) ?? fallback) : fallback;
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
  return normalizeHighlightUsers(
    record.usernames.map((username: unknown) => ({ username, color })),
    color,
  );
}

export function parseHighlightUsersSettings(value: unknown): HighlightUsersSettings | null {
  if (typeof value !== 'string' || !value.trim()) return null;

  try {
    const record = asRecord(JSON.parse(value));
    if (!record) return null;
    const version = typeof record.version === 'number' ? record.version : 1;

    return {
      users: migrateHighlightUsers(record),
      mentionColor: readColor(record.mentionColor, DefaultMentionColor),
      replyColor:
        version >= 2 && typeof record.replyColor === 'string'
          ? readColor(record.replyColor, DefaultZenXAccentColor)
          : null,
      highlightReplies: record.highlightReplies !== false,
      highlightSelf: record.highlightSelf === true,
    };
  } catch {
    return null;
  }
}

export async function getHighlightUsersSettings(): Promise<HighlightUsersSettings> {
  const [storedSettings, storedReplies, storedSelf, storedMentionColor, storedReplyColor] = await Promise.all([
    getModuleSetting(HighlightUsersSettingId),
    getModuleSetting(HighlightRepliesSettingId),
    getModuleSetting(HighlightSelfSettingId),
    getModuleSetting(MentionColorSettingId),
    getModuleSetting(ReplyColorSettingId),
  ]);
  const parsed = parseHighlightUsersSettings(storedSettings);

  const settings = parsed ?? DefaultHighlightUsersSettings;
  const highlightReplies = typeof storedReplies === 'boolean' ? storedReplies : settings.highlightReplies;
  const highlightSelf = typeof storedSelf === 'boolean' ? storedSelf : settings.highlightSelf;
  const mentionColor = readColor(storedMentionColor, settings.mentionColor);
  const replyColor =
    typeof storedReplyColor === 'string' ? readColor(storedReplyColor, DefaultZenXAccentColor) : settings.replyColor;

  if (typeof storedReplies !== 'boolean' && parsed) setModuleSetting(HighlightRepliesSettingId, highlightReplies);
  if (typeof storedSelf !== 'boolean' && parsed) setModuleSetting(HighlightSelfSettingId, highlightSelf);
  if (typeof storedMentionColor !== 'string' && parsed) setModuleSetting(MentionColorSettingId, mentionColor);
  if (typeof storedReplyColor !== 'string' && parsed?.replyColor) {
    setModuleSetting(ReplyColorSettingId, parsed.replyColor);
  }

  return { ...settings, mentionColor, replyColor, highlightReplies, highlightSelf };
}

export async function saveHighlightUsersSettings(settings: HighlightUsersSettings): Promise<void> {
  await saveModuleSetting(HighlightUsersSettingId, JSON.stringify({ version: 5, ...settings }));
}

export async function hasHighlightUsersSettings(): Promise<boolean> {
  const settings = parseHighlightUsersSettings(await getModuleSetting(HighlightUsersSettingId));
  return Boolean(settings?.users.length);
}

export function subscribeHighlightUsersSettings(listener: () => void): () => void {
  const unsubscribers = [
    subscribeModuleSetting(HighlightUsersSettingId, listener),
    subscribeModuleSetting(HighlightRepliesSettingId, listener),
    subscribeModuleSetting(HighlightSelfSettingId, listener),
    subscribeModuleSetting(MentionColorSettingId, listener),
    subscribeModuleSetting(ReplyColorSettingId, listener),
  ];
  return (): void => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

export function getMessageHighlight(
  message: ChatMessage,
  settings: HighlightUsersSettings | null,
  currentUsername: string | null,
  zenxAccentColor = DefaultZenXAccentColor,
): MessageHighlight | null {
  if (!settings) return null;

  const currentUser = normalizeHighlightUsername(currentUsername ?? '');
  const sender = normalizeHighlightUsername(message.sender.username);
  if (currentUser && sender === currentUser) {
    if (!settings.highlightSelf) return null;
    return { color: normalizeZenXAccentColor(zenxAccentColor), label: 'You sent a message' };
  }

  if (settings.highlightReplies && currentUser) {
    if (normalizeHighlightUsername(message.reply?.username ?? '') === currentUser) {
      return { color: settings.replyColor ?? normalizeZenXAccentColor(zenxAccentColor), label: 'Replying to you' };
    }
    if (messageMentionsUsername(message.content, currentUser)) {
      return { color: settings.mentionColor, label: 'Mentions you' };
    }
  }

  const highlightedUser = settings.users.find((user) => user.username === sender);
  return highlightedUser ? { color: highlightedUser.color, label: `${message.sender.username} sent a message` } : null;
}
