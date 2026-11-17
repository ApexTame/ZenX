import type { CustomCommand } from '~/modules/custom-commands/types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&');
}

function textFormat(value: string): string {
  return value
    .split(/(\s+|\d+)/u)
    .filter(Boolean)
    .map((part) => (/^\d+$/u.test(part) ? '\\d+' : /^\s+$/u.test(part) ? '\\s+' : escapeRegex(part)))
    .join('');
}

function tokenFormat(value: string): string {
  if (/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/iu.test(value))
    return '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';

  const url = value.match(/^(https?:\/\/|www\.)([^/?#\s]+)([\s\S]*)$/iu);
  if (url) {
    let source = escapeRegex(url[1] + url[2]);
    let end = 0;
    for (const parameter of url[3].matchAll(/([?&][^=&#]*=)([^&#]*)/gu)) {
      source += textFormat(url[3].slice(end, parameter.index)) + escapeRegex(parameter[1]);
      if (parameter[2]) source += '[^&#\\s]+';
      end = parameter.index + parameter[0].length;
    }
    return source + textFormat(url[3].slice(end));
  }

  // Short uppercase groups interleaved with digits are likely an ID.
  const runs = value.match(/[a-z]+|\d+/giu);
  if (
    /^[A-Z\d]{8,}$/u.test(value) &&
    runs &&
    runs.length >= 4 &&
    runs.every((run) => /^\d/u.test(run) || run.length <= 3)
  )
    return runs.map((run) => (/^\d/u.test(run) ? '\\d+' : `[a-z]{${run.length}}`)).join('');
  return textFormat(value);
}

export function createRegexPattern(value: string): string {
  const phrase = value.trim();
  if (phrase.length < 3) throw new Error('Enter a message or phrase with at least 3 characters.');
  if (phrase.length > 256) throw new Error('Use a shorter phrase (maximum 256 characters).');
  const source = phrase
    .split(/(\s+)/u)
    .map((part) => (/^\s+$/u.test(part) ? '\\s+' : tokenFormat(part)))
    .join('');
  if (source.length + 2 > 256) throw new Error('Use a shorter phrase so the regex fits within 256 characters.');
  return `/^${source}$/${/^[\d\s]+$/u.test(phrase) ? 'u' : 'iu'}`;
}

export const RegexCommand: CustomCommand = {
  name: 'regex',
  aliases: ['regx'],
  usage: 'regex <phrase>',
  description: 'Copy a regex that matches this message format.',
  helpText: [
    'Usage: /regex <message or phrase>',
    'Example: /regex 1903895920 → /^\\d+$/u',
    'Matches whole messages with changing numbers, spacing, IDs and link parameters. Words and link domains stay specific.',
    'Copies the regex for you to paste into /nuke. Matching ignores letter case.',
  ].join('\n'),
  moderatorOnly: false,
  execute: (value) => {
    if (!value.trim()) return { help: RegexCommand };
    try {
      return { copyRegex: createRegexPattern(value) };
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not convert this phrase.';
    }
  },
};
