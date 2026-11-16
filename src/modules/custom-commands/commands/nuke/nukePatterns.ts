import type { ChatMessage } from '~/types/chat';
import {
  isNukeProtectedMessage,
  normalizeNukeText,
  NUKE_HISTORY_SECONDS,
} from '~/modules/custom-commands/commands/nuke/nukeMatching';

export interface NukePatternSuggestion {
  label: string;
  pattern: string;
  messages: ChatMessage[];
  userCount: number;
  messageCount: number;
}

interface Candidate {
  label: string;
  pattern: string;
  messages: ChatMessage[];
  users: Set<number>;
  count: number;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&');
}

/** Groups are collected in one pass; previews retain only 20 examples per group. */
export function getNukePatternSuggestions(messages: ChatMessage[]): NukePatternSuggestion[] {
  const candidates = new Map<string, Candidate>();
  const seen = new Set<string>();
  const add = (key: string, label: string, pattern: string, message: ChatMessage): void => {
    let candidate = candidates.get(key);
    if (!candidate) {
      candidate = { label, pattern, messages: [], users: new Set(), count: 0 };
      candidates.set(key, candidate);
    }
    candidate.count += 1;
    candidate.users.add(message.sender.id);
    if (candidate.messages.length < 20) candidate.messages.push(message);
  };

  const now = Date.now();
  const cutoff = now - NUKE_HISTORY_SECONDS * 1000;
  for (const message of messages) {
    if (
      seen.has(message.id) ||
      message.moderationState ||
      isNukeProtectedMessage(message) ||
      message.content.length > 500 ||
      message.sender.id <= 0
    )
      continue;
    const timestamp = Date.parse(message.createdAt);
    if (!Number.isFinite(timestamp) || timestamp < cutoff || timestamp > now) continue;
    seen.add(message.id);
    const content = normalizeNukeText(message.content);
    if (content.length < 4 || content.length > 250) continue;
    // Quotes force literal interpretation, including phrases starting with / or --.
    const quote = content.includes('"') ? "'" : '"';
    if (!content.includes('"') || !content.includes("'"))
      add(`text:${content}`, 'Repeated text, including disguised variants', `${quote}${content}${quote}`, message);

    if (/^\d{4,}$/u.test(message.content)) add('numeric', 'Long number-only messages', '/^\\d{4,}$/u', message);

    const raw = message.content;
    const numbers = [...raw.matchAll(/\d+/gu)];
    if (numbers.length === 1 && /\p{L}/u.test(raw)) {
      const number = numbers[0];
      const before = raw.slice(0, number.index);
      const after = raw.slice(number.index + number[0].length);
      const source = `^${escapeRegex(before)}\\d+${escapeRegex(after)}$`;
      if (source.length <= 256)
        add(`numbers:${source}`, 'Same message with changing numbers', `/${source}/iu`, message);
    }

    const domains = new Set(
      (content.match(/(?:https?:\/\/|www\.)([a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,24}/gu) ?? []).map((url) =>
        url.replace(/^(?:https?:\/\/|www\.)/u, '').replace(/^www\./u, ''),
      ),
    );
    for (const domain of domains) {
      add(`domain:${domain}`, `Repeated link to ${domain}`, `"${domain}"`, message);
    }
  }

  const results: NukePatternSuggestion[] = [];
  const matchedGroups = new Set<string>();
  for (const candidate of [...candidates.values()].sort((a, b) => b.count - a.count)) {
    if (candidate.count < 3 || candidate.users.size < 2) continue;
    const key = candidate.messages
      .map((message) => message.id)
      .sort()
      .join(',');
    if (matchedGroups.has(key)) continue;
    matchedGroups.add(key);
    results.push({
      label: candidate.label,
      pattern: candidate.pattern,
      messages: candidate.messages,
      userCount: candidate.users.size,
      messageCount: candidate.count,
    });
    if (results.length === 5) break;
  }
  return results;
}
