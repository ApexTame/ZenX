import type {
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

export function pickDefaultSubtitleTrack(tracks: SubtitleTrack[]): SubtitleTrack | null {
  if (!tracks.length) return null;
  const preferredLanguage = (typeof navigator !== 'undefined' ? navigator.language : 'en').split('-')[0]?.toLowerCase();

  return (
    tracks.find((track) => track.isDefault) ??
    (preferredLanguage ? tracks.find((track) => track.language === preferredLanguage) : undefined) ??
    tracks.find((track) => track.language === 'en') ??
    tracks.find((track) => track.autoSelect) ??
    tracks[0] ??
    null
  );
}

export function parseSubtitlePlaylist(playlist: string, playlistUrl: string): SubtitleSegment[] {
  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const segments: SubtitleSegment[] = [];
  let pendingDuration = 0;
  let elapsed = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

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

  return segments;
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
  const blocks = vtt
    .replace(/^\uFEFF/u, '')
    .replace(/\r\n?/gu, '\n')
    .split(/\n{2,}/u);
  const cues: RawVttCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (!lines.length) continue;

    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex < 0) continue;

    const [startRaw, restRaw] = lines[timingIndex]!.split('-->');
    if (!startRaw || !restRaw) continue;

    const start = parseVttTimestamp(startRaw);
    const end = parseVttTimestamp(restRaw.trim().split(/\s+/u)[0] ?? '');
    if (start === null || end === null) continue;

    const text = cleanCueText(lines.slice(timingIndex + 1).join(' '));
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

function isAlphaNumChar(char: string): boolean {
  const code = char.charCodeAt(0);
  if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122)) return true;
  if (code < 128) return false;
  return /[\p{L}\p{N}]/u.test(char);
}

export function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function normalizeQueryText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function appendNormalizedText(
  text: string,
  baseRawOffset: number,
  normChars: string[],
  normRawIndices: number[],
): void {
  let lastWasSpace = normChars.length === 0 || normChars[normChars.length - 1] === ' ';

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (ch === "'" || ch === '’') continue;

    const rawIndex = baseRawOffset + i;
    if (isAlphaNumChar(ch)) {
      const lower = ch.toLowerCase();
      for (let j = 0; j < lower.length; j += 1) {
        normChars.push(lower[j]!);
        normRawIndices.push(rawIndex);
      }
      lastWasSpace = false;
    } else if (!lastWasSpace) {
      normChars.push(' ');
      normRawIndices.push(rawIndex);
      lastWasSpace = true;
    }
  }
}
