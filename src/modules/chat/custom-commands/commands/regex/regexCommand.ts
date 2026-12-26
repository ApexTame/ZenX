import { compileChatRegex, escapePattern } from '~/common/chat/chatPatterns';

function field(source: string, length: number, loose: boolean): string {
  if (loose) return `${source}+`;
  let pattern = '';
  while (length > 0) {
    const count = Math.min(length, 64);
    pattern += source + (count === 1 ? '' : `{${count}}`);
    length -= count;
  }
  return pattern;
}

function textPattern(text: string, loose: boolean): string {
  const id = /^[A-Z\d]{8,}$/u.test(text) && (text.match(/[A-Z]+|\d+/gu)?.length ?? 0) >= 4;
  return text
    .split(/(\d+)/u)
    .map((part) =>
      /^\d+$/u.test(part)
        ? field('\\d', part.length, loose)
        : id && /^[A-Z]{1,3}$/u.test(part)
          ? field('[a-z]', part.length, false)
          : escapePattern(part),
    )
    .join('');
}

function sampleToken(token: string, loose: boolean): string {
  if (/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/iu.test(token))
    return '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
  const link = token.match(/^((?:https?:\/\/|www\.)[^/?#]+)([\s\S]*)$/iu);
  if (!link) return textPattern(token, loose);
  let pattern = escapePattern(link[1]);
  let end = 0;
  for (const parameter of link[2].matchAll(/([?&])([^=&#]+)=([^&#]*)/gu)) {
    pattern += textPattern(link[2].slice(end, parameter.index), loose);
    pattern += escapePattern(parameter[1] + parameter[2] + '=');
    const dynamic = /^(?:ref|referral|code|invite|token|session|sessionid|cachebuster)$/iu.test(parameter[2]);
    pattern +=
      dynamic && /^[a-z\d]+$/iu.test(parameter[3])
        ? field('[a-z0-9]', parameter[3].length, loose)
        : escapePattern(parameter[3]);
    end = parameter.index + parameter[0].length;
  }
  return pattern + textPattern(link[2].slice(end), loose);
}

/** Independent text-to-regex conversion; this command never invokes moderation. */
export function generateRegex(argumentsText: string): string {
  const loose = /^--loose(?:\s|$)/iu.test(argumentsText.trim());
  const sample = (loose ? argumentsText.trim().replace(/^--loose\s*/iu, '') : argumentsText).trim();
  if (sample.length < 3) throw new Error('Enter a spam sample with at least 3 characters.');
  if (sample.length > 2000) throw new Error('Samples can contain at most 2000 characters.');
  const source = sample
    .split(/(\s+)/u)
    .map((token) => (/^\s+$/u.test(token) ? '\\s+' : sampleToken(token, loose)))
    .join('');
  const pattern = `/^${source}$/${/^[\d\s]+$/u.test(sample) ? 'u' : 'iu'}`;
  compileChatRegex(pattern);
  return pattern;
}
