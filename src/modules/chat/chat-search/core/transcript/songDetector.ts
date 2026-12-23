import { countSpread } from '~/modules/chat/chat-search/core/transcript/chapterVocabulary';
import {
  hasMusicTag,
  normalizeTranscriptText,
  tokenizeNormalized,
} from '~/modules/chat/chat-search/core/transcript/transcriptText';
import { CueKindLyrics, CueKindSpeech } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { TranscriptCue } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

const PhraseWords = 5;
const MinRefrainUses = 3;
const MinRefrainGapSeconds = 5;
const MaxRefrainGapSeconds = 150;
const BinSeconds = 10;
const WindowBins = 2;
const MinWindowWords = 12;
const MinRefrainShare = 0.3;
const EdgeRefrainShare = 0.12;
const MinSongSeconds = 90;
const MaxVerseSeconds = 100;

interface Bin {
  words: number;
  refrain: number;
}

/**
 * Tags cues that belong to a song. A song is recognized by its refrain: distinctive phrases that
 * return within a couple of minutes. Unclear passages stay speech so real chapters are never hidden.
 */
export function classifySongCues(cues: TranscriptCue[]): Uint8Array {
  const kinds = new Uint8Array(cues.length).fill(CueKindSpeech);
  const words: string[] = [];
  const times: number[] = [];
  const isTagged: boolean[] = [];
  for (const cue of cues) {
    const tagged = hasMusicTag(cue.text);
    for (const word of tokenizeNormalized(normalizeTranscriptText(cue.text))) {
      words.push(word);
      times.push(cue.start);
      isTagged.push(tagged);
    }
  }
  if (words.length < PhraseWords * 4) return kinds;

  const common = countSpread(words).findCommon();
  const isRefrain = new Uint8Array(words.length);
  const lastSeen = new Map<string, { position: number; uses: number }>();
  // A looped clip repeats its words too, but only a chorus keeps coming back.
  const chorusTimes: number[] = [];
  for (let i = 0; i + PhraseWords <= words.length; i += 1) {
    const phrase = words.slice(i, i + PhraseWords);
    if (new Set(phrase).size < 4) continue;
    if (!phrase.some((word) => word.length > 2 && !common.has(word))) continue;
    const key = phrase.join(' ');
    const previous = lastSeen.get(key);
    const gap = previous ? times[i]! - times[previous.position]! : Infinity;
    // Overlapping captions of the same line are one use.
    if (previous && gap < MinRefrainGapSeconds) continue;
    if (!previous || gap > MaxRefrainGapSeconds) {
      lastSeen.set(key, { position: i, uses: 1 });
      continue;
    }
    const uses = previous.uses + 1;
    lastSeen.set(key, { position: i, uses });
    if (uses >= MinRefrainUses) chorusTimes.push(times[i]!);
    isRefrain.fill(1, previous.position, previous.position + PhraseWords);
    isRefrain.fill(1, i, i + PhraseWords);
  }

  const bins: Bin[] = Array.from({ length: Math.floor(times[times.length - 1]! / BinSeconds) + 1 }, () => ({
    words: 0,
    refrain: 0,
  }));
  for (const index of words.keys()) {
    const bin = bins[Math.floor(times[index]! / BinSeconds)]!;
    bin.words += 1;
    bin.refrain += isTagged[index] ? 1 : isRefrain[index]!;
  }

  const shares = bins.map((_, index) => {
    const total: Bin = { words: 0, refrain: 0 };
    for (let i = Math.max(0, index - WindowBins); i <= Math.min(bins.length - 1, index + WindowBins); i += 1) {
      total.words += bins[i]!.words;
      total.refrain += bins[i]!.refrain;
    }
    return total.words < MinWindowWords ? 0 : total.refrain / total.words;
  });

  const refrains: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < shares.length; i += 1) {
    if (shares[i]! < MinRefrainShare) continue;
    let first = i;
    let last = i;
    while (first > 0 && shares[first - 1]! >= EdgeRefrainShare) first -= 1;
    while (last + 1 < shares.length && shares[last + 1]! >= EdgeRefrainShare) last += 1;
    const start = first * BinSeconds;
    const end = (last + 1) * BinSeconds;
    const previous = refrains[refrains.length - 1];
    // Verses between two refrains rarely repeat, so join refrains that sit close together.
    if (previous && start - previous.end <= MaxVerseSeconds) previous.end = end;
    else refrains.push({ start, end });
    i = last;
  }

  const songs = refrains.filter(
    ({ start, end }) => end - start >= MinSongSeconds && chorusTimes.some((time) => time >= start && time < end),
  );
  let song = 0;
  for (const [index, cue] of cues.entries()) {
    while (song < songs.length && cue.start >= songs[song]!.end) song += 1;
    if (songs[song] && cue.start >= songs[song]!.start) kinds[index] = CueKindLyrics;
  }
  return kinds;
}
