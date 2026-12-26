import { getSenderBadgeKeys } from '~/common/chat/badgePresentation';
import { normalizeChatUsername } from '~/common/chat/mentions';
import { asRecord } from '~/common/objects';
import { getModuleSetting, saveModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import type { ChatMessage } from '~/types/chat';
import type { HighlightMessageSettings, MessageHighlight } from '~/types/highlight';

interface HighlightMessageRoleDefinition {
  id: keyof HighlightMessageSettings;
  label: string;
  description: string;
  badgeKeys: string[];
  color: string;
}

export const HighlightMessagesSettingId = 'highlight-messages-settings';
const BotRixUserId = 1_160_406;

export const HighlightMessageRoles: HighlightMessageRoleDefinition[] = [
  {
    id: 'staff',
    label: 'Kick Staff',
    description: 'Kick employees and platform staff.',
    badgeKeys: ['staff', 'kickstaff'],
    color: '#ff8a5b',
  },
  {
    id: 'broadcaster',
    label: 'Broadcaster',
    description: 'The owner of the current channel.',
    badgeKeys: ['broadcaster'],
    color: '#b794f4',
  },
  {
    id: 'verified',
    label: 'Verified Account',
    description: 'Accounts verified by Kick.',
    badgeKeys: ['verified'],
    color: '#37c6d0',
  },
  {
    id: 'bot',
    label: 'Bot',
    description: 'Accounts marked as bots by Kick.',
    badgeKeys: ['bot'],
    color: '#94a3b8',
  },
  {
    id: 'moderator',
    label: 'Moderator',
    description: 'Channel and global moderators.',
    badgeKeys: ['moderator'],
    color: '#f472b6',
  },
  {
    id: 'vip',
    label: 'VIP',
    description: 'Accounts with the channel VIP role.',
    badgeKeys: ['vip'],
    color: '#c4b5fd',
  },
  {
    id: 'founder',
    label: 'Founder',
    description: 'Founding subscribers of the channel.',
    badgeKeys: ['founder'],
    color: '#f59e72',
  },
  {
    id: 'og',
    label: 'OG',
    description: 'Accounts with the Kick OG badge.',
    badgeKeys: ['og'],
    color: '#67e8a6',
  },
  {
    id: 'subgifter',
    label: 'Sub Gifter',
    description: 'Accounts with a subscription gifting badge.',
    badgeKeys: ['subgifter'],
    color: '#e879f9',
  },
  {
    id: 'subscriber',
    label: 'Subscriber',
    description: 'Current subscribers of the channel.',
    badgeKeys: ['subscriber'],
    color: '#5eead4',
  },
];

export const DefaultHighlightMessageSettings: HighlightMessageSettings = {
  staff: false,
  broadcaster: false,
  verified: false,
  bot: false,
  moderator: false,
  vip: false,
  founder: false,
  og: false,
  subgifter: false,
  subscriber: false,
};

export function parseHighlightMessageSettings(value: unknown): HighlightMessageSettings | null {
  if (typeof value !== 'string' || !value.trim()) return null;

  try {
    const stored = asRecord(JSON.parse(value));
    const roles = asRecord(stored?.roles);
    if (!roles) return null;

    return Object.fromEntries(
      HighlightMessageRoles.map(({ id }) => [id, roles[id] === true]),
    ) as HighlightMessageSettings;
  } catch {
    return null;
  }
}

export async function getHighlightMessageSettings(): Promise<HighlightMessageSettings> {
  return (
    parseHighlightMessageSettings(await getModuleSetting(HighlightMessagesSettingId)) ?? DefaultHighlightMessageSettings
  );
}

export async function saveHighlightMessageSettings(settings: HighlightMessageSettings): Promise<void> {
  await saveModuleSetting(HighlightMessagesSettingId, JSON.stringify({ version: 1, roles: settings }));
}

export async function hasHighlightMessageSettings(): Promise<boolean> {
  const settings = parseHighlightMessageSettings(await getModuleSetting(HighlightMessagesSettingId));
  return settings ? HighlightMessageRoles.some(({ id }) => settings[id]) : false;
}

export function subscribeHighlightMessageSettings(listener: () => void): () => void {
  return subscribeModuleSetting(HighlightMessagesSettingId, listener);
}

export function getRoleMessageHighlight(
  message: ChatMessage,
  settings: HighlightMessageSettings,
  currentUsername: string | null,
): MessageHighlight | null {
  if (!HighlightMessageRoles.some(({ id }) => settings[id])) return null;
  if (currentUsername && normalizeChatUsername(message.sender.username) === normalizeChatUsername(currentUsername)) {
    return null;
  }

  const badgeKeys = getSenderBadgeKeys(message.sender);
  const isBot = badgeKeys.has('bot') || message.sender.id === BotRixUserId;
  const role = HighlightMessageRoles.find(
    ({ id, badgeKeys: roleBadgeKeys }) =>
      settings[id] && (isBot ? id === 'bot' : id !== 'bot' && roleBadgeKeys.some((key) => badgeKeys.has(key))),
  );
  return role ? { color: role.color, label: `${role.label} sent a message` } : null;
}
