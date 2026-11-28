import type {
  ParsedSubtitlePlaylist,
  RawVttCue,
  SubtitleSegment,
  SubtitleTrack,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

const HtmlEntities: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

const CueTimingPattern = /^(\d{1,2}:)?\d{2}:\d{2}[.,]\d{3}\s+-->\s+(\d{1,2}:)?\d{2}:\d{2}[.,]\d{3}/u;

function parseAttributes(value: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/gu;

  for (const match of value.matchAll(pattern)) {
    const key = match[1];
    const rawValue = match[2];
    if (key && rawValue) attributes[key] = rawValue.replace(/^"|"$/gu, '');
  }

  return attributes;
}

export function parseSubtitleTracks(playlist: string, manifestUrl: string): SubtitleTrack[] {
  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const seenUrls = new Set<string>();
  const tracks: SubtitleTrack[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('#EXT-X-MEDIA:')) continue;

    const attributes = parseAttributes(line.slice('#EXT-X-MEDIA:'.length));
    if (attributes.TYPE !== 'SUBTITLES' || !attributes.URI) continue;

    let playlistUrl: string;
    try {
      playlistUrl = new URL(attributes.URI, manifestUrl).href;
    } catch {
      continue;
    }

    if (seenUrls.has(playlistUrl)) continue;
    seenUrls.add(playlistUrl);

    const language = (attributes.LANGUAGE ?? '').trim().toLowerCase() || `track-${tracks.length + 1}`;
    const name = (attributes.NAME ?? '').trim() || language.toUpperCase();

    tracks.push({
      id: `${language}:${tracks.length}`,
      language,
      name,
      playlistUrl,
      isDefault: attributes.DEFAULT === 'YES',
      autoSelect: attributes.AUTOSELECT === 'YES',
    });
  }

  return tracks;
}

export function pickDefaultSubtitleTrack(tracks: SubtitleTrack[], vodLanguage?: string | null): SubtitleTrack | null {
  if (!tracks.length) return null;
  const vodLang = vodLanguage?.trim().slice(0, 2).toLowerCase();
  const browserLang = (typeof navigator !== 'undefined' ? navigator.language : 'en').split('-')[0]?.toLowerCase();

  return (
    (vodLang ? tracks.find((track) => track.language.slice(0, 2) === vodLang) : undefined) ??
    tracks.find((track) => track.isDefault) ??
    (browserLang ? tracks.find((track) => track.language.slice(0, 2) === browserLang) : undefined) ??
    tracks.find((track) => track.language === 'en') ??
    tracks.find((track) => track.autoSelect) ??
    tracks[0] ??
    null
  );
}

export function parseSubtitlePlaylist(playlist: string, playlistUrl: string): ParsedSubtitlePlaylist {
  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const segments: SubtitleSegment[] = [];
  let pendingDuration = 0;
  let elapsed = 0;
  let totalSeconds = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXT-X-TWITCH-TOTAL-SECS:')) {
      const parsed = Number.parseFloat(line.slice('#EXT-X-TWITCH-TOTAL-SECS:'.length));
      if (Number.isFinite(parsed) && parsed > 0) totalSeconds = parsed;
      continue;
    }

    if (line.startsWith('#EXTINF:')) {
      const parsed = Number.parseFloat(line.slice('#EXTINF:'.length).split(',')[0] ?? '');
      pendingDuration = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
      continue;
    }

    if (line.startsWith('#')) continue;

    let url: string;
    try {
      url = new URL(line, playlistUrl).href;
    } catch {
      continue;
    }

    const duration = pendingDuration || 10;
    segments.push({ index: segments.length, url, start: elapsed, end: elapsed + duration });
    elapsed += duration;
    pendingDuration = 0;
  }

  return { segments, totalSeconds: totalSeconds > 0 ? totalSeconds : elapsed };
}

function parseVttTimestamp(value: string): number | null {
  const parts = value.trim().split(':');
  if (parts.length < 2 || parts.length > 3) return null;

  let seconds = 0;
  for (const part of parts) {
    const number = Number(part.replace(',', '.'));
    if (!Number.isFinite(number) || number < 0) return null;
    seconds = seconds * 60 + number;
  }
  return seconds;
}

function cleanCueText(raw: string): string {
  return raw
    .replace(/<[^>]*>/gu, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp);/gu, (entity) => HtmlEntities[entity] ?? entity)
    .replace(/\s+/gu, ' ')
    .trim();
}

export function parseWebVttCues(vtt: string, segment?: SubtitleSegment): RawVttCue[] {
  const lines = vtt
    .replace(/^\uFEFF/u, '')
    .replace(/\r\n?/gu, '\n')
    .split('\n');
  const cues: RawVttCue[] = [];
  let cursor = 0;

  while (cursor < lines.length) {
    const line = lines[cursor]!.trim();
    if (!CueTimingPattern.test(line)) {
      cursor += 1;
      continue;
    }

    const [startRaw, restRaw] = line.split('-->');
    cursor += 1;
    if (!startRaw || !restRaw) continue;

    const start = parseVttTimestamp(startRaw);
    const end = parseVttTimestamp(restRaw.trim().split(/\s+/u)[0] ?? '');
    const textLines: string[] = [];

    while (cursor < lines.length) {
      const nextLine = lines[cursor]!.trim();
      if (!nextLine || CueTimingPattern.test(nextLine)) break;
      textLines.push(nextLine);
      cursor += 1;
    }

    if (start === null || end === null) continue;
    const text = cleanCueText(textLines.join(' '));
    if (!text) continue;

    cues.push({ start, end: Math.max(start, end), text });
  }

  // Handle segment-relative VTT clocks if a stream ever emits 0-based cues per segment.
  if (segment && segment.start >= 20 && cues.length > 0) {
    const segmentDuration = Math.max(1, segment.end - segment.start);
    const maxCueEnd = cues.reduce((max, cue) => Math.max(max, cue.end), 0);
    if (maxCueEnd <= segmentDuration + 5) {
      return cues.map((cue) => ({ start: cue.start + segment.start, end: cue.end + segment.start, text: cue.text }));
    }
  }

  return cues;
}

export function normalizeTranscriptText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function tokenizeNormalized(norm: string): string[] {
  return norm ? norm.split(' ').filter(Boolean) : [];
}

/**
 * Builds a normalized string alongside a character-by-character index map back into `raw`.
 * Used to align NFKD/punctuation-insensitive highlights accurately onto raw transcript snippets.
 */
export function buildNormalizedMap(raw: string): { norm: string; normToRaw: Int32Array } {
  const chars: string[] = [];
  const rawIndices: number[] = [];
  let lastWasSpace = true;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (ch === "'" || ch === '’') continue;

    const folded = ch
      .toLowerCase()
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '');
    if (/[\p{L}\p{N}]/u.test(folded)) {
      for (let j = 0; j < folded.length; j += 1) {
        const sub = folded[j]!;
        if (/[\p{L}\p{N}]/u.test(sub)) {
          chars.push(sub);
          rawIndices.push(i);
          lastWasSpace = false;
        }
      }
    } else if (!lastWasSpace) {
      chars.push(' ');
      rawIndices.push(i);
      lastWasSpace = true;
    }
  }

  if (chars.length > 0 && chars[chars.length - 1] === ' ') {
    chars.pop();
    rawIndices.pop();
  }

  return { norm: chars.join(''), normToRaw: Int32Array.from(rawIndices) };
}
