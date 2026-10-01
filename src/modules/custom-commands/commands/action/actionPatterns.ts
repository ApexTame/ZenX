import type { ChatFeedItem } from '~/types/events';
import type { ChatMessage } from '~/types/chat';

export interface ActionPatternSuggestion {
  label: string;
  pattern: string;
  messages: ChatMessage[];
  userCount: number;
}

function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&');
}

export function getActionPatternSuggestions(items: ChatFeedItem[]): ActionPatternSuggestion[] {
  const messages = items
    .slice(-300)
    .flatMap((item) =>
      item.kind === 'message' && !item.message.moderationState && item.message.content.length <= 500
        ? [item.message]
        : [],
    );
  const candidates = new Map<string, { label: string; messages: ChatMessage[] }>();
  const add = (source: string, label: string, message: ChatMessage): void => {
    const candidate = candidates.get(source);
    if (candidate) candidate.messages.push(message);
    else candidates.set(source, { label, messages: [message] });
  };

  for (const message of messages) {
    const content = message.content.trim();
    if (!content) continue;

    if (/^\d{4,}(?:\s+\d{4,})*$/u.test(content)) {
      add('^\\s*\\d{4,}(?:\\s+\\d{4,})*\\s*$', 'Number-only messages', message);
    }
    if (/^(?=.*=)(?=.*[+*/×÷-])[\d\s()+*/×÷=-]+$/u.test(content)) {
      add('^(?=.*=)(?=.*[+*/×÷-])[\\d\\s()+*/×÷=-]+$', 'Math expressions', message);
    }
    if (/[\p{L}]/u.test(content) && /\d/u.test(content)) {
      const parts = content.match(/\d+|\s+|[^\d\s]+/gu) ?? [];
      const source = parts
        .map((part) =>
          /^\d+$/u.test(part) ? '\\d+' : /^\s+$/u.test(part) ? '\\s+' : escapePattern(part.toLocaleLowerCase()),
        )
        .join('');
      add(`^\\s*${source}\\s*$`, 'Same text with changing numbers', message);

      if (/^[\p{L}\d_-]{8,}$/u.test(content)) {
        add(
          '^\\s*(?=[\\p{L}\\d_-]*\\p{L})(?=[\\p{L}\\d_-]*\\d)[\\p{L}\\d_-]{8,}\\s*$',
          'Mixed letters and numbers',
          message,
        );
      }
    }
    if (content.length >= 4) {
      const source = content.split(/\s+/u).map(escapePattern).join('\\s+').toLocaleLowerCase();
      add(`^\\s*${source}\\s*$`, 'Repeated message', message);
    }
  }

  const suggestions: ActionPatternSuggestion[] = [];
  const matchedGroups = new Set<string>();
  for (const [source, candidate] of candidates) {
    if (candidate.messages.length < 3 || new Set(candidate.messages.map((message) => message.sender.id)).size < 2)
      continue;

    const expression = new RegExp(source, 'iu');
    const matches = messages.filter((message) => expression.test(message.content));
    const key = matches.map((message) => message.id).join(',');
    if (matchedGroups.has(key)) continue;
    matchedGroups.add(key);
    suggestions.push({
      label: candidate.label,
      pattern: `/${source}/iu`,
      messages: matches,
      userCount: new Set(matches.map((message) => message.sender.id)).size,
    });
  }
  return suggestions.sort((first, second) => second.messages.length - first.messages.length).slice(0, 5);
}
