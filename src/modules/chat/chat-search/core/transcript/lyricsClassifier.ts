import {
  classifyCaptionMusicMarker,
  foldInflection,
  isGrammarWord,
  normalizeTranscriptText,
  tokenizeNormalized,
} from '~/modules/chat/chat-search/core/transcript/transcriptText';
import {
  CueKindLyrics,
  CueKindSpeech,
  CueKindUnknown,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { TranscriptCue } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

interface CueGroup {
  firstCue: number;
  lastCue: number;
  start: number;
  end: number;
  gapBefore: number;
  rawText: string;
  words: string[];
  /** Indices of words occurring at individual cue or clause endings (strong rhyme positions). */
  endingWordIndices: number[];
  markerOnly: boolean;
  explicitMusic: boolean;
}

const MaxGroupSeconds = 13;
const MaxGroupWords = 48;
const PauseBreakSeconds = 2.2;
const RefrainClusterGapSeconds = 180;
const RefrainMinCrossGapSeconds = 8;
const RefrainMaxCrossGapSeconds = 160;
const OpeningGreeting =
  /\b(?:good (?:morning|afternoon|evening)|(?:hello|hey|what['’]?s (?:up|good)) (?:chat|everyone|guys))\b/iu;
const MaxOpeningSongSearchSeconds = 180;
const MaxOpeningMusicSeconds = 600;
const MaxFirstOpeningHookSeconds = 55;
const MaxGapBetweenOpeningHooksSeconds = 135;
const MaxGapForContinuingHooksSeconds = 65;

// Scripts without whitespace word boundaries where space-delimited heuristics do not apply.
const NonSpaceScriptPattern =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu;

// Pure syntactic auxiliary/wh-question inversion (catches unpunctuated spoken ASR questions without a phrase dictionary).
const SpokenQuestionSyntaxPattern =
  /\b(?:what|why|how|where|when|who)\s+(?:are|is|was|were|do|does|did|am|can|could|should|would|will)\s+(?:i|you|we|they|he|she|it|that|this)\b|\b(?:should|could|would|can|will|did|do|does|are|am)\s+(?:i|you|we|they|he|she)\s+(?:just|even|really|please|get|go|do|say|know|think|have|like|make|be|want)\b|\b(?:wasn'?t\s+it|isn'?t\s+it|aren'?t\s+you)\b/iu;

// Tiny closed set of vocal hesitations and live-stream backchannels rarely present in transcribed song lyrics.
const DiscourseDisfluencies = new Set([
  'uh',
  'uhh',
  'um',
  'umm',
  'hm',
  'hmm',
  'erm',
  'ok',
  'okay',
  'alright',
  'yep',
  'nah',
  'lol',
  'lmao',
  'guys',
  'bro',
  'dude',
  'chat',
  'wait',
  'actually',
  'literally',
  'honestly',
]);

// Closed-class 1st/2nd-person personal pronouns distinguishing direct vocal address from 3rd-person news/narration.
const PersonalAddressPronouns = new Set(['i', 'me', 'my', 'you', 'your', 'we', 'our', 'im', 'youre']);

// Unstressed function words excluded from phonetic rhyme tails (keeps stressed rhyming words like "you/new", "me/be", "now/down").
const UnstressedRhymeExclusions = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'but',
  'by',
  'can',
  'did',
  'for',
  'from',
  'had',
  'has',
  'have',
  'her',
  'him',
  'his',
  'how',
  'in',
  'is',
  'it',
  'its',
  'not',
  'of',
  'on',
  'or',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'to',
  'was',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'with',
]);

function isPredominantlyNonSpaceScript(text: string): boolean {
  const letters = text.replace(/[\s\p{P}\p{S}\d]/gu, '');
  if (!letters.length) return false;
  const nonSpaceHits = letters.match(NonSpaceScriptPattern)?.length ?? 0;
  return nonSpaceHits / letters.length >= 0.45;
}

function buildCueGroups(cues: TranscriptCue[]): CueGroup[] {
  const groups: CueGroup[] = [];

  let firstCue = 0;
  let lastCue = 0;
  let start = cues[0]!.start;
  let end = cues[0]!.end;
  let gapBefore = 0;
  let parts: string[] = [cues[0]!.text];
  let wordCount = cues[0]!.text.split(/\s+/u).length;
  const firstMarker = classifyCaptionMusicMarker(cues[0]!.text);
  let markerOnly = firstMarker.markerOnly;
  let explicitMusic = firstMarker.hasMusicTag && !markerOnly;

  const flush = (): void => {
    const rawText = parts.join(' ');
    const words: string[] = [];
    const endingWordIndices: number[] = [];

    for (const part of parts) {
      const clauses = part.split(/[.!?,;]+/u);
      for (const clause of clauses) {
        const clauseWords = tokenizeNormalized(normalizeTranscriptText(clause));
        if (!clauseWords.length) continue;
        for (const w of clauseWords) words.push(w);
        endingWordIndices.push(words.length - 1);
      }
    }

    groups.push({
      firstCue,
      lastCue,
      start,
      end,
      gapBefore,
      rawText,
      words,
      endingWordIndices,
      markerOnly,
      explicitMusic,
    });
  };

  for (let i = 1; i < cues.length; i += 1) {
    const cue = cues[i]!;
    const gap = Math.max(0, cue.start - end);
    const cueWords = cue.text.split(/\s+/u).length;
    const endedSentence = /[.!?]$/u.test(parts[parts.length - 1] ?? '');
    const marker = classifyCaptionMusicMarker(cue.text);
    const cueMarkerOnly = marker.markerOnly;
    const cueExplicitMusic = marker.hasMusicTag && !cueMarkerOnly;

    // Isolate marker-only and explicit-music cues so caption markers never contaminate adjacent dialogue.
    const musicMarkerBoundary = markerOnly || cueMarkerOnly || explicitMusic !== cueExplicitMusic;
    const shouldBreak =
      musicMarkerBoundary ||
      gap >= PauseBreakSeconds ||
      cue.start - start >= MaxGroupSeconds ||
      wordCount + cueWords > MaxGroupWords ||
      (endedSentence && wordCount >= 16);

    if (shouldBreak) {
      flush();
      firstCue = i;
      lastCue = i;
      start = cue.start;
      end = cue.end;
      gapBefore = gap;
      parts = [cue.text];
      wordCount = cueWords;
      markerOnly = cueMarkerOnly;
      explicitMusic = cueExplicitMusic;
    } else {
      parts.push(cue.text);
      wordCount += cueWords;
      end = Math.max(end, cue.end);
      lastCue = i;
    }
  }

  flush();
  return groups;
}

/**
 * Detects locally clustered chorus/refrain hooks in O(n) without any hardcoded cliché list:
 * - Trigrams recurring across >= 3 distant VOD clusters (>180s apart) are automatically discounted
 *   as streamer catchphrases / spoken clichés.
 * - Overlapping trigrams from the same repeated hook collapse into distinct hook evidence per group.
 */
function computeLocalRefrainHooks(groups: CueGroup[]): { hits: Float32Array; recurrences: Uint8Array } {
  const hits = new Float32Array(groups.length);
  const recurrences = new Uint8Array(groups.length);
  const occurrences = new Map<string, Array<{ group: number; time: number; minWord: number; maxWord: number }>>();

  for (let g = 0; g < groups.length; g += 1) {
    const group = groups[g]!;
    // Only index unmarked groups so tagged music cues cannot donate refrain counts to unmarked runs.
    if (group.markerOnly || group.explicitMusic) continue;
    const { words, start } = group;
    for (let i = 0; i <= words.length - 3; i += 1) {
      const a = words[i]!;
      const b = words[i + 1]!;
      const c = words[i + 2]!;
      if (a === b || b === c || a === c) continue;
      if (DiscourseDisfluencies.has(a) || DiscourseDisfluencies.has(b) || DiscourseDisfluencies.has(c)) continue;
      if (isGrammarWord(a) && isGrammarWord(b) && isGrammarWord(c)) continue;

      const tri = `${a} ${b} ${c}`;
      let runs = occurrences.get(tri);
      if (!runs) {
        runs = [];
        occurrences.set(tri, runs);
      }
      const last = runs[runs.length - 1];
      if (last && last.group === g) {
        last.maxWord = i;
      } else {
        runs.push({ group: g, time: start, minWord: i, maxWord: i });
      }
    }
  }

  const groupHookPositions: number[][] = Array.from({ length: groups.length }, () => []);

  for (const runs of occurrences.values()) {
    if (runs.length === 1 && runs[0]!.maxWord - runs[0]!.minWord < 3) continue;

    // Count distinct temporal clusters separated by >180s across the VOD; globally scattered phrases are spoken clichés.
    let clusters = 1;
    for (let r = 1; r < runs.length; r += 1) {
      if (runs[r]!.time - runs[r - 1]!.time > RefrainClusterGapSeconds) clusters += 1;
    }
    if (clusters >= 3) continue;

    let backNear = 0;
    let fwdNear = 0;
    for (let r = 0; r < runs.length; r += 1) {
      const cur = runs[r]!;
      const sameGroupHook = cur.maxWord - cur.minWord >= 3;

      while (backNear + 1 < r && cur.time - runs[backNear + 1]!.time >= RefrainMinCrossGapSeconds) backNear += 1;
      const backDt = r > 0 ? cur.time - runs[backNear]!.time : 0;
      const hasBackHook = r > 0 && backDt >= RefrainMinCrossGapSeconds && backDt <= RefrainMaxCrossGapSeconds;

      if (fwdNear <= r) fwdNear = r + 1;
      while (fwdNear < runs.length && runs[fwdNear]!.time - cur.time < RefrainMinCrossGapSeconds) fwdNear += 1;
      const hasFwdHook = fwdNear < runs.length && runs[fwdNear]!.time - cur.time <= RefrainMaxCrossGapSeconds;

      if (hasBackHook || hasFwdHook) {
        const recurrenceCount = hasBackHook && hasFwdHook ? 3 : 2;
        recurrences[cur.group] = Math.max(recurrences[cur.group]!, recurrenceCount);
      }
      if (sameGroupHook || hasBackHook || hasFwdHook) {
        groupHookPositions[cur.group]!.push(cur.minWord);
      }
    }
  }

  for (let g = 0; g < groups.length; g += 1) {
    const positions = groupHookPositions[g]!;
    if (!positions.length) continue;
    positions.sort((a, b) => a - b);
    let distinctHooks = 1;
    let lastPos = positions[0]!;
    for (let i = 1; i < positions.length; i += 1) {
      if (positions[i]! - lastPos >= 3) {
        distinctHooks += 1;
        lastPos = positions[i]!;
      }
    }
    hits[g] = distinctHooks;
  }

  return { hits, recurrences };
}

// Sparse ASR often puts an entire chorus in a handful of short cues. Confirm
// that opening run with the same refrain evidence across the verse and chorus.
function recoverOpeningSong(
  groups: CueGroup[],
  states: Uint8Array,
  evidence: {
    hooks: Float32Array;
    recurrences: Uint8Array;
    rhymeScores: Float32Array;
    disfluencies: Uint16Array;
    questions: Uint16Array;
  },
): void {
  const opening = groups[0]!;
  if (opening.start > 90 || states[0] === CueKindLyrics) return;

  const { hooks, recurrences, rhymeScores, disfluencies, questions } = evidence;
  let firstHookTime: number | undefined;
  let lastSupportedGroup = -1;
  let recurringGroups = 0;
  let hasThirdOccurrence = false;
  let hookCount = 0;
  let rhymeScore = 0;
  let wordCount = 0;
  let lastHookTime = -Infinity;

  for (let i = 0; i < groups.length; i += 1) {
    const group = groups[i]!;
    const elapsed = group.start - opening.start;
    const recurrenceCount = recurrences[i]!;
    const lastSupported = lastSupportedGroup >= 0 ? groups[lastSupportedGroup]! : undefined;
    if (!recurrenceCount && OpeningGreeting.test(group.rawText)) {
      if (lastSupported && i === lastSupportedGroup + 2 && group.start - lastSupported.end <= 30) {
        const tail = groups[i - 1]!;
        if (
          tail.words.length <= 12 &&
          tail.words.some((word) => word.length >= 4 && !isGrammarWord(word) && lastSupported.words.includes(word))
        ) {
          lastSupportedGroup += 1;
        }
      }
      break;
    }

    const pastSongWindow = lastSupported
      ? elapsed > MaxOpeningMusicSeconds ||
        group.start - Math.max(lastSupported.end, lastHookTime) > MaxGapBetweenOpeningHooksSeconds
      : elapsed > MaxOpeningSongSearchSeconds || (firstHookTime === undefined && elapsed > MaxFirstOpeningHookSeconds);
    if (
      pastSongWindow ||
      questions[i]! > 0 ||
      disfluencies[i]! >= 2 ||
      group.gapBefore > 35 ||
      group.markerOnly ||
      group.explicitMusic ||
      states[i] === CueKindUnknown
    )
      break;

    if (lastSupported) {
      if (recurrenceCount) {
        // Keep the opening music together when neighbouring choruses corroborate it.
        if (group.start - lastHookTime <= MaxGapForContinuingHooksSeconds) lastSupportedGroup = i;
        lastHookTime = group.start;
      } else if (group.start - lastHookTime <= 35 && rhymeScores[i]! >= 1) {
        lastSupportedGroup = i;
      }
      continue;
    }

    wordCount += group.words.length;
    rhymeScore += rhymeScores[i]!;
    if (!recurrenceCount) continue;
    firstHookTime ??= group.start;
    recurringGroups += 1;
    hookCount += hooks[i]!;
    hasThirdOccurrence ||= recurrenceCount === 3;
    if (group.start - firstHookTime < 40 || wordCount < 45) continue;

    const recurringChorus = recurringGroups >= 3 && hasThirdOccurrence && rhymeScore >= 1;
    const variedRefrain = recurringGroups >= 2 && hookCount >= 4 && rhymeScore >= 3;
    if (!recurringChorus && !variedRefrain) continue;
    lastSupportedGroup = i;
    lastHookTime = group.start;
  }

  if (lastSupportedGroup >= 0) states.fill(CueKindLyrics, 0, lastSupportedGroup + 1);
}

/**
 * Extracts a cached phonetic rhyme coda once per distinct token using pure spelling-to-sound rules
 * (preserving silent-e long vowels and folding common English diphthongs) with zero hardcoded word list.
 */
function createRhymeTailExtractor(): (word: string, atEnding: boolean) => string | null {
  const endingCache = new Map<string, string | null>();
  const internalCache = new Map<string, string | null>();
  const stressedGlidePattern = /(?:ay|oy|ow|oo|ee|ie|ue)$/u;

  return (word: string, atEnding: boolean): string | null => {
    const cache = atEnding ? endingCache : internalCache;
    const cached = cache.get(word);
    if (cached !== undefined) return cached;

    let result: string | null = null;
    const minWordLen = atEnding ? 2 : 3;
    const badSuffix = word.length >= 5 && /(?:ing|tion|ment|ness|able|ible|less|ly|ty)$/u.test(word);

    if (word.length >= minWordLen && !UnstressedRhymeExclusions.has(word) && !badSuffix) {
      const match = word.match(/[aeiouy]+[bcdfghjklmnpqrstvwxz]*e?$/u);
      if (match) {
        const tail = match[0]
          .replace(/ck$/u, 'k')
          .replace(/igh/u, 'i')
          .replace(/ey$/u, 'ay')
          .replace(/(?:ew|ue|ou)$/u, 'oo')
          .replace(/ou(?=[bcdfghjklmnpqrstvwxz])/u, 'ow');
        if (tail.length >= 3 || (tail.length === 2 && (atEnding || stressedGlidePattern.test(tail)))) {
          result = tail;
        }
      }
    }

    cache.set(word, result);
    return result;
  };
}

function scoreGroupRhymes(
  words: string[],
  endingIndices: number[],
  prevEndingWords: string[],
  rhymeTail: (word: string, atEnding: boolean) => string | null,
): number {
  let weightedPairs = 0;

  // Cross-group end-rhyme continuity when a couplet spans adjacent cue groups (e.g. "screen" -> "seen").
  if (prevEndingWords.length > 0 && endingIndices.length > 0) {
    const firstEndWord = words[endingIndices[0]!]!;
    const firstTail = rhymeTail(firstEndWord, true);
    if (firstTail) {
      const firstRoot = foldInflection(firstEndWord);
      for (const prevWord of prevEndingWords) {
        if (prevWord === firstEndWord || foldInflection(prevWord) === firstRoot) continue;
        if (rhymeTail(prevWord, true) === firstTail) {
          weightedPairs += 1.4;
          break;
        }
      }
    }
  }

  // Higher weight for rhymes landing on actual cue / clause boundaries.
  for (let aIdx = 0; aIdx < endingIndices.length; aIdx += 1) {
    const posA = endingIndices[aIdx]!;
    const wordA = words[posA]!;
    const tailA = rhymeTail(wordA, true);
    if (!tailA) continue;
    const rootA = foldInflection(wordA);

    for (let bIdx = aIdx + 1; bIdx < Math.min(endingIndices.length, aIdx + 4); bIdx += 1) {
      const posB = endingIndices[bIdx]!;
      const wordB = words[posB]!;
      if (wordB === wordA || foldInflection(wordB) === rootA) continue;
      if (rhymeTail(wordB, true) === tailA) {
        weightedPairs += 1.4;
        break;
      }
    }
  }

  // Internal bar-spaced rhymes (3..15 words apart, covering 1–2 musical bars).
  for (let i = 0; i < words.length; i += 1) {
    const wordA = words[i]!;
    const tailA = rhymeTail(wordA, false);
    if (!tailA) continue;
    const rootA = foldInflection(wordA);

    for (let j = i + 3; j <= Math.min(words.length - 1, i + 15); j += 1) {
      const wordB = words[j]!;
      if (wordB === wordA || foldInflection(wordB) === rootA) continue;
      if (rhymeTail(wordB, false) === tailA) {
        weightedPairs += 1.0;
        break;
      }
    }
  }

  return weightedPairs;
}

/** True if any of the last 3 substantive words of `prev` shares a folded root with the first 3 of `next` (e.g. "dream" -> "dreams"). */
function hasBoundaryRootEcho(prevWords: string[], nextWords: string[]): boolean {
  const prevTail = prevWords.slice(-3).filter((w) => w.length >= 3 && !isGrammarWord(w));
  const nextHead = nextWords.slice(0, 3).filter((w) => w.length >= 3 && !isGrammarWord(w));
  for (const a of prevTail) {
    const rootA = foldInflection(a);
    for (const b of nextHead) {
      if (foldInflection(b) === rootA) return true;
    }
  }
  return false;
}

/**
 * Classifies every deduplicated cue as speech (0), lyrics (1), or unknown (2) using short
 * pause/clause cue groups, locally-clustered refrains, phonetic rhymes, 3-state Viterbi
 * decoding, and independent explicit-vs-unmarked verification.
 */
export function classifyCueSpeechKinds(cues: TranscriptCue[]): Uint8Array {
  const kinds = new Uint8Array(cues.length);
  if (!cues.length) return kinds;

  const groups = buildCueGroups(cues);
  const count = groups.length;

  const { hits: refrainHooks, recurrences } = computeLocalRefrainHooks(groups);
  const rhymeTail = createRhymeTailExtractor();

  const emitSpeech = new Float64Array(count);
  const emitLyrics = new Float64Array(count);
  const emitUnknown = new Float64Array(count);
  const groupDisfluencyCounts = new Uint16Array(count);
  const groupQuestionCounts = new Uint16Array(count);
  const groupPronounCounts = new Uint16Array(count);
  const groupLyricSignals = new Float32Array(count);
  const groupRhymeScores = new Float32Array(count);
  const groupExplicitFlags = new Uint8Array(count);

  for (let i = 0; i < count; i += 1) {
    const group = groups[i]!;
    const { rawText, words, endingWordIndices } = group;
    const n = words.length;

    if (group.markerOnly) {
      emitSpeech[i] = -2.5;
      emitLyrics[i] = -2.5;
      emitUnknown[i] = 2.8;
      continue;
    }

    const questions = (rawText.match(/\?/gu)?.length ?? 0) + Number(SpokenQuestionSyntaxPattern.test(rawText));
    groupQuestionCounts[i] = questions;

    // Explicit singing markers confirm sung vocals unless the caption is a spoken question (e.g. "♪ Can you hear me? ♪").
    if (group.explicitMusic && questions === 0 && (n >= 3 || rawText.trim().length >= 8)) {
      emitSpeech[i] = -4.5;
      emitLyrics[i] = 4.5;
      emitUnknown[i] = -1.5;
      groupLyricSignals[i] = 4.5;
      groupExplicitFlags[i] = 1;
      continue;
    }

    // Surface `unknown` for unmarked scripts without whitespace word boundaries rather than misclassifying.
    if (isPredominantlyNonSpaceScript(rawText)) {
      emitSpeech[i] = -1.8;
      emitLyrics[i] = -2.5;
      emitUnknown[i] = 2.5;
      continue;
    }

    let disfluencyHits = 0;
    let pronounHits = 0;
    for (const w of words) {
      if (DiscourseDisfluencies.has(w)) disfluencyHits += 1;
      if (PersonalAddressPronouns.has(w)) pronounHits += 1;
    }
    groupDisfluencyCounts[i] = disfluencyHits;
    groupPronounCounts[i] = pronounHits;

    if (n < 8) {
      const strongSpeech = questions > 0 || disfluencyHits > 0;
      emitSpeech[i] = strongSpeech ? 2.8 : 0.15;
      emitLyrics[i] = strongSpeech ? -3.5 : -0.05;
      emitUnknown[i] = strongSpeech ? -1.5 : 0.08;
      continue;
    }

    const disfluencyRate = disfluencyHits / n;
    const pronounRate = pronounHits / n;
    const prevGroup = i > 0 && group.gapBefore < 4.5 && !groups[i - 1]!.markerOnly ? groups[i - 1]! : null;
    const prevEndingWords = prevGroup ? prevGroup.endingWordIndices.slice(-2).map((idx) => prevGroup.words[idx]!) : [];
    const rhymeScore = scoreGroupRhymes(words, endingWordIndices, prevEndingWords, rhymeTail);
    const rhymeRate = rhymeScore / n;
    const hooks = refrainHooks[i] ?? 0;
    const wps = n / Math.max(1, group.end - group.start);
    groupRhymeScores[i] = rhymeScore;

    // Structural song evidence: locally clustered refrain hooks, clause-ending/internal rhymes, and steady cadence.
    let lyricEvidence = 0;
    if (hooks >= 3) lyricEvidence += 2.6;
    else if (hooks >= 2) lyricEvidence += 1.9;
    else if (hooks >= 1) lyricEvidence += 1.25;

    if (rhymeScore >= 3.2 && rhymeRate >= 0.08) lyricEvidence += 2.1;
    else if (rhymeScore >= 2.0 && rhymeRate >= 0.05) lyricEvidence += 1.5;
    else if (rhymeScore >= 1.0 && rhymeRate >= 0.025) lyricEvidence += 0.9;

    if (disfluencyRate <= 0.025 && questions === 0) {
      if (pronounRate >= 0.18 && n >= 12) lyricEvidence += 1.15;
      else if (pronounRate >= 0.13 && n >= 12) lyricEvidence += 0.85;
      if (wps >= 1.7 && wps <= 2.9 && n >= 16) lyricEvidence += 0.45;
    }

    groupLyricSignals[i] = lyricEvidence;

    let speechEvidence = 0.8;
    if (questions > 0) speechEvidence += Math.min(3.5, questions * 1.75);
    if (disfluencyRate >= 0.06) speechEvidence += 2.8;
    else if (disfluencyRate >= 0.025) speechEvidence += 1.65;
    else if (disfluencyHits > 0) speechEvidence += 0.55;

    const netLyric = lyricEvidence - speechEvidence;
    emitSpeech[i] = Math.max(-4.0, Math.min(4.5, -netLyric));
    emitLyrics[i] = Math.max(-4.5, Math.min(4.5, netLyric));
    emitUnknown[i] = Math.abs(netLyric) < 0.35 && n < 12 ? 0.25 : -1.4;
  }

  // 3-state Viterbi decoding: 0 = speech, 1 = lyrics, 2 = unknown.
  const dp = [new Float64Array(count), new Float64Array(count), new Float64Array(count)];
  const back = [new Uint8Array(count), new Uint8Array(count), new Uint8Array(count)];

  dp[0]![0] = emitSpeech[0]!;
  dp[1]![0] = emitLyrics[0]!;
  dp[2]![0] = emitUnknown[0]! - 0.6;

  for (let i = 1; i < count; i += 1) {
    const gap = groups[i]!.gapBefore;
    const explicitBoundary = groupExplicitFlags[i] !== groupExplicitFlags[i - 1];
    const switchCost = explicitBoundary ? 0 : gap >= 4.0 ? 1.15 : gap >= 2.0 ? 1.85 : 3.0;
    const unknownSwitchCost = explicitBoundary ? 0 : gap >= 2.5 ? 1.3 : 2.2;
    const emissions = [emitSpeech[i]!, emitLyrics[i]!, emitUnknown[i]!];

    for (let cur = 0; cur < 3; cur += 1) {
      let bestPrev = 0;
      let bestScore = -Infinity;
      for (let prev = 0; prev < 3; prev += 1) {
        const penalty = prev === cur ? 0 : cur === 2 || prev === 2 ? unknownSwitchCost : switchCost;
        const score = dp[prev]![i - 1]! - penalty;
        if (score > bestScore) {
          bestScore = score;
          bestPrev = prev;
        }
      }
      dp[cur]![i] = bestScore + emissions[cur]!;
      back[cur]![i] = bestPrev;
    }
  }

  const groupStates = new Uint8Array(count);
  let bestFinal = 0;
  for (let s = 1; s < 3; s += 1) {
    if (dp[s]![count - 1]! > dp[bestFinal]![count - 1]!) bestFinal = s;
  }
  groupStates[count - 1] = bestFinal;
  for (let i = count - 1; i >= 1; i -= 1) {
    groupStates[i - 1] = back[groupStates[i]!]![i]!;
  }

  // Bridge brief instrumental/ad-lib gaps (<= 35s) strictly between unmarked lyric runs when uninterrupted by speech/unknown.
  let scan = 0;
  while (scan < count) {
    if (groupStates[scan] !== CueKindLyrics || groupExplicitFlags[scan]!) {
      scan += 1;
      continue;
    }
    let endA = scan;
    while (endA + 1 < count && groupStates[endA + 1] === CueKindLyrics && !groupExplicitFlags[endA + 1]) endA += 1;

    let nextStart = endA + 1;
    while (nextStart < count && groupStates[nextStart] !== CueKindLyrics) nextStart += 1;

    if (nextStart < count && !groupExplicitFlags[nextStart] && groups[nextStart]!.start - groups[endA]!.end <= 35) {
      let cleanBridge = true;
      for (let k = endA + 1; k < nextStart; k += 1) {
        const isSparseOrLyrical = groups[k]!.words.length < 24 || groupLyricSignals[k]! > 0;
        if (
          groups[k]!.markerOnly ||
          groupStates[k] === CueKindUnknown ||
          groupQuestionCounts[k]! > 0 ||
          groupDisfluencyCounts[k]! >= 2 ||
          !isSparseOrLyrical
        ) {
          cleanBridge = false;
          break;
        }
      }
      if (cleanBridge) {
        for (let k = endA + 1; k < nextStart; k += 1) groupStates[k] = CueKindLyrics;
        continue;
      }
    }

    scan = endA + 1;
  }

  // Independent confirmation: explicit music-tagged groups are always lyrics; unmarked runs are verified on unmarked evidence alone.
  let runStart = 0;
  while (runStart < count) {
    if (groupStates[runStart] !== CueKindLyrics || groupExplicitFlags[runStart]!) {
      runStart += 1;
      continue;
    }
    let runEnd = runStart;
    while (runEnd + 1 < count && groupStates[runEnd + 1] === CueKindLyrics && !groupExplicitFlags[runEnd + 1]) {
      runEnd += 1;
    }

    const runDuration = groups[runEnd]!.end - groups[runStart]!.start;
    const groupCount = runEnd - runStart + 1;
    let runWords = 0;
    let runDisfluencies = 0;
    let runQuestions = 0;
    let runPronouns = 0;
    let runSignalSum = 0;
    let runHooks = 0;
    let runRhymeSum = 0;

    for (let k = runStart; k <= runEnd; k += 1) {
      runWords += groups[k]!.words.length;
      runDisfluencies += groupDisfluencyCounts[k]!;
      runQuestions += groupQuestionCounts[k]!;
      runPronouns += groupPronounCounts[k]!;
      runSignalSum += groupLyricSignals[k]!;
      runHooks += refrainHooks[k] ?? 0;
      runRhymeSum += groupRhymeScores[k]!;
    }

    const meanSignal = runSignalSum / groupCount;
    const disfluencyRate = runWords > 0 ? runDisfluencies / runWords : 1;
    const pronounRate = runWords > 0 ? runPronouns / runWords : 0;
    const rhymeRate = runWords > 0 ? runRhymeSum / runWords : 0;

    // Require sustained lyrical structure (local refrains + phonetic rhymes) and reject 3rd-person news/dialogue.
    const cleanSpeechGate = disfluencyRate <= 0.015 && runQuestions <= 1;
    const notThirdPersonNarration = pronounRate >= 0.115 || (runHooks >= 2 && rhymeRate >= 0.015);
    const strongStructure =
      (runHooks >= 2 && rhymeRate >= 0.015) || (rhymeRate >= 0.028 && runHooks >= 1) || rhymeRate >= 0.036;

    const confirmedUnmarked =
      cleanSpeechGate &&
      notThirdPersonNarration &&
      strongStructure &&
      runDuration >= 60 &&
      runWords >= 95 &&
      groupCount >= 4 &&
      meanSignal >= 0.95;

    if (!confirmedUnmarked) {
      for (let k = runStart; k <= runEnd; k += 1) groupStates[k] = CueKindSpeech;
    } else {
      // Bounded backward onset recovery: recover an opening verse (up to 2 groups / <= 25s) immediately
      // before a confirmed song when continuity holds (e.g. "dream" -> "dreams") and no speech turn interrupts it.
      const runStartTime = groups[runStart]!.start;
      for (let cursor = runStart - 1; cursor >= Math.max(0, runStart - 2); cursor -= 1) {
        const prev = groups[cursor]!;
        const next = groups[cursor + 1]!;
        if (prev.markerOnly || groupExplicitFlags[cursor]! || groupStates[cursor] !== CueKindSpeech) break;
        if (next.start - prev.end > 5.0 || runStartTime - prev.start > 25) break;
        if (groupQuestionCounts[cursor]! > 0) break;

        const prevWords = prev.words.length;
        const prevDisfluencies = groupDisfluencyCounts[cursor]!;
        const prevDisfluencyRate = prevWords > 0 ? prevDisfluencies / prevWords : 1;
        if (prevDisfluencies >= 2 || prevDisfluencyRate > 0.08) break;

        const rootEcho = hasBoundaryRootEcho(prev.words, next.words);
        const hasLyricSignal = groupLyricSignals[cursor]! >= 0.65 || groupRhymeScores[cursor]! > 0;
        if (!rootEcho && !hasLyricSignal) break;

        groupStates[cursor] = CueKindLyrics;
      }
    }

    runStart = runEnd + 1;
  }

  recoverOpeningSong(groups, groupStates, {
    hooks: refrainHooks,
    recurrences,
    rhymeScores: groupRhymeScores,
    disfluencies: groupDisfluencyCounts,
    questions: groupQuestionCounts,
  });

  for (let g = 0; g < count; g += 1) {
    const { firstCue, lastCue } = groups[g]!;
    kinds.fill(groupStates[g]!, firstCue, lastCue + 1);
  }

  return kinds;
}
