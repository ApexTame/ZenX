import type { ChatAutoModeration, ChatModerationState } from '~/types/chat';
import type { ChatEvent } from '~/types/events';
import { asRecord } from '~/common/objects';

export interface MessageModerationDetails {
  deleted: true;
  autoModeration?: ChatAutoModeration;
}

export interface DeletedMessageUpdate extends MessageModerationDetails {
  messageId: string;
}

export function getVisibleModerationState(
  state: ChatModerationState | undefined,
  autoModeration: ChatAutoModeration | undefined,
  canModerate: boolean,
): ChatModerationState | undefined {
  if (canModerate || (state === 'deleted' && autoModeration)) return state;
  return undefined;
}

function collectRecords(value: unknown): Record<string, unknown>[] {
  const first = asRecord(value);
  if (!first) return [];

  const records: Record<string, unknown>[] = [];
  const seen = new Set<Record<string, unknown>>();
  const add = (record: Record<string, unknown> | null): void => {
    if (!record || seen.has(record)) return;
    seen.add(record);
    records.push(record);
  };

  add(first);
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (!record) continue;
    add(asRecord(record.data));
    add(asRecord(record.message));
    add(asRecord(record.moderation));
    add(asRecord(record.moderationState));
    add(asRecord(record.moderation_state));
  }

  return records;
}

function getRuleLabel(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  const rule = asRecord(value);
  if (!rule) return null;

  const label = rule.rule ?? rule.name ?? rule.category;
  return typeof label === 'string' ? label.trim() || null : null;
}

function getRules(records: Record<string, unknown>[]): string[] {
  const rules = records.flatMap((record) => {
    const value = record.violatedRules ?? record.violated_rules ?? record.rules;
    const entries = Array.isArray(value) ? value : [value];
    return entries.map(getRuleLabel).filter((label): label is string => Boolean(label));
  });
  return [...new Set(rules)];
}

function hasTrue(records: Record<string, unknown>[], keys: string[]): boolean {
  return records.some((record) => keys.some((key) => record[key] === true));
}

function hasDeletedStatus(records: Record<string, unknown>[]): boolean {
  return records.some((record) => {
    const status = [record.type, record.status, record.action]
      .filter((value): value is string => typeof value === 'string')
      .join(' ')
      .toLocaleLowerCase();
    return typeof record.deleted_at === 'string' || status.includes('delete');
  });
}

function getMessageId(records: Record<string, unknown>[]): string {
  for (const record of records) {
    const message = asRecord(record.message);
    const value = message?.id ?? record.message_id ?? record.messageId ?? record.id;
    if (typeof value === 'string' || typeof value === 'number') return String(value);
  }
  return '';
}

export function getMessageModerationDetails(value: unknown): MessageModerationDetails | null {
  const records = collectRecords(value);
  if (!records.length) return null;

  const rules = getRules(records);
  const autoModerated =
    rules.length > 0 || hasTrue(records, ['aiModerated', 'ai_moderated', 'isAiModerated', 'is_ai_moderated']);
  const deleted =
    autoModerated || hasTrue(records, ['deleted', 'isDeleted', 'is_deleted']) || hasDeletedStatus(records);
  if (!deleted) return null;

  return {
    deleted: true,
    ...(autoModerated ? { autoModeration: { rules } } : {}),
  };
}

export function getDeletedMessageUpdate(value: unknown): DeletedMessageUpdate | null {
  const records = collectRecords(value);
  const messageId = getMessageId(records);
  const details = getMessageModerationDetails(value);
  if (!messageId) return null;
  return {
    messageId,
    deleted: true,
    ...(details?.autoModeration ? { autoModeration: details.autoModeration } : {}),
  };
}

type ModerationEventValue = Extract<ChatEvent, { kind: 'ban' | 'unban' | 'timeout' | 'untimeout' | 'clear-prevented' }>;

export function formatModerationDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} seconds`;
  if (seconds < 3_600) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 86_400) return `${Math.round(seconds / 3_600)} hours`;
  return `${Math.round(seconds / 86_400)} days`;
}

export function formatModerationEvent(event: ModerationEventValue): string {
  if (event.kind === 'clear-prevented') return 'Clear Chat Prevented By ZenX.';
  if (event.kind === 'ban') return `${event.moderator} banned ${event.username}.`;
  if (event.kind === 'unban') return `${event.moderator} unbanned ${event.username}.`;
  if (event.kind === 'untimeout') return `${event.moderator} removed ${event.username}'s timeout.`;
  return `${event.moderator} timed out ${event.username} for ${formatModerationDuration(event.duration)}.`;
}
