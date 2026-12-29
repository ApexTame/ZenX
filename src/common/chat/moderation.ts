import type { ChatAutoModeration, ChatMessage } from '~/types/chat';
import type { ChatEvent } from '~/types/events';
import type { KeywordModerationRule } from '~/types/moderation';
import { asRecord, isRecord } from '~/common/objects';

export function isKeywordModerationRule(value: unknown): value is KeywordModerationRule {
  if (!isRecord(value)) return false;
  const { action, matchMode, scope, protectRoles } = value;
  return (
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    typeof value.enabled === 'boolean' &&
    typeof value.phrase === 'string' &&
    typeof value.note === 'string' &&
    typeof value.channelSlug === 'string' &&
    typeof value.timeoutMinutes === 'number' &&
    (value.reason === undefined || typeof value.reason === 'string') &&
    (action === 'delete' || action === 'timeout' || action === 'ban') &&
    (matchMode === 'contains' || matchMode === 'word' || matchMode === 'exact' || matchMode === 'pattern') &&
    (scope === 'channel' || scope === 'shared') &&
    (protectRoles === undefined || protectRoles === 'mods' || protectRoles === 'vips' || protectRoles === 'subs')
  );
}

export interface MessageModerationDetails {
  autoModeration?: ChatAutoModeration;
}

export interface DeletedMessageUpdate extends MessageModerationDetails {
  messageId: string;
}

export function getModerationLabel(state: ChatMessage['moderationState']): string | null {
  if (state === 'deleted') return '(Deleted)';
  if (state === 'banned') return '(Banned)';
  if (state === 'timedout') return '(Timed out)';
  return null;
}

export function formatAutoModRule(rule: string): string {
  return rule.trim().replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ');
}

export function formatAutoModRules(rules: readonly string[]): string[] {
  const formatted: string[] = [];
  for (const rule of rules) {
    const label = formatAutoModRule(rule);
    if (label && !formatted.includes(label)) formatted.push(label);
  }
  return formatted;
}

export function mergeAutoModeration(
  current: ChatAutoModeration | undefined,
  next: ChatAutoModeration | undefined,
): ChatAutoModeration | undefined {
  if (!next) return current;
  if (!current) return next;
  const additions = next.rules.filter((rule) => !current.rules.includes(rule));
  return additions.length ? { rules: [...current.rules, ...additions] } : current;
}

const nestedRecordKeys = ['data', 'message', 'moderation', 'moderationState', 'moderation_state'] as const;
const autoModFlagKeys = ['aiModerated', 'ai_moderated', 'isAiModerated', 'is_ai_moderated'] as const;
const deletedFlagKeys = ['deleted', 'isDeleted', 'is_deleted'] as const;
const ruleListKeys = ['violatedRules', 'violated_rules', 'rules'] as const;
const deletedStatusKeys = ['type', 'status', 'action'] as const;

function collectRecords(value: unknown): Record<string, unknown>[] {
  const envelope = asRecord(value);
  if (!envelope) return [];

  const root = asRecord(envelope.data) ?? envelope;
  const records: Record<string, unknown>[] = root === envelope ? [root] : [root, envelope];
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    for (const key of nestedRecordKeys) {
      const nested = asRecord(record[key]);
      if (nested && !records.includes(nested)) records.push(nested);
    }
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
  const rules: string[] = [];
  for (const record of records) {
    for (const key of ruleListKeys) {
      const value = record[key];
      if (value == null) continue;
      for (const entry of Array.isArray(value) ? value : [value]) {
        const label = getRuleLabel(entry);
        if (label && !rules.includes(label)) rules.push(label);
      }
    }
  }
  return rules;
}

function hasTrue(records: Record<string, unknown>[], keys: readonly string[]): boolean {
  return records.some((record) => keys.some((key) => record[key] === true));
}

function hasDeletedStatus(records: Record<string, unknown>[]): boolean {
  return records.some((record) => {
    if (typeof record.deleted_at === 'string' && record.deleted_at.trim().length > 0) return true;
    for (const key of deletedStatusKeys) {
      const value = record[key];
      if (typeof value === 'string' && value.toLowerCase().includes('delete')) return true;
    }
    return false;
  });
}

function toId(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function getMessageId(records: Record<string, unknown>[]): string {
  for (const record of records) {
    const message = asRecord(record.message);
    const id = toId(message?.id) || toId(record.message_id) || toId(record.messageId);
    if (id) return id;
  }
  for (const record of records) {
    const id = toId(record.id);
    if (id) return id;
  }
  return '';
}

function getModerationDetailsFromRecords(records: Record<string, unknown>[]): MessageModerationDetails | null {
  if (!records.length) return null;

  const rules = getRules(records);
  const autoModerated = rules.length > 0 || hasTrue(records, autoModFlagKeys);
  const deleted = autoModerated || hasTrue(records, deletedFlagKeys) || hasDeletedStatus(records);
  if (!deleted) return null;

  return autoModerated ? { autoModeration: { rules } } : {};
}

export function getMessageModerationDetails(value: unknown): MessageModerationDetails | null {
  return getModerationDetailsFromRecords(collectRecords(value));
}

export function getDeletedMessageUpdate(value: unknown): DeletedMessageUpdate | null {
  const records = collectRecords(value);
  const messageId = getMessageId(records);
  if (!messageId) return null;
  return { messageId, ...getModerationDetailsFromRecords(records) };
}

type ModerationEventValue = Extract<ChatEvent, { kind: 'ban' | 'unban' | 'timeout' | 'untimeout' | 'clear-prevented' }>;

function formatDurationUnit(value: number, unit: string): string {
  const count = Math.max(1, Math.round(value));
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

export function formatModerationDuration(seconds: number): string {
  if (seconds < 60) return formatDurationUnit(seconds, 'second');
  if (seconds < 3_600) return formatDurationUnit(seconds / 60, 'minute');
  if (seconds < 86_400) return formatDurationUnit(seconds / 3_600, 'hour');
  return formatDurationUnit(seconds / 86_400, 'day');
}

export function formatModerationEvent(event: ModerationEventValue): string {
  if (event.kind === 'clear-prevented') return 'Clear Chat Prevented By ZenX.';
  if (event.kind === 'ban') return `${event.moderator} banned ${event.username}.`;
  if (event.kind === 'unban') return `${event.moderator} unbanned ${event.username}.`;
  if (event.kind === 'untimeout') return `${event.moderator} removed ${event.username}'s timeout.`;
  return `${event.moderator} timed out ${event.username} for ${formatModerationDuration(event.duration)}.`;
}
