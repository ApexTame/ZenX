import { isChapterStatement, isSpecificChapterAction } from '~/modules/chat/chat-search/core/transcript/chapterPhrases';
import { isProfaneToken } from '~/modules/chat/chat-search/core/transcript/profanityFilter';
import {
  capitalizeFirstLetter,
  extractRawClauses,
  foldInflection,
  isLexicalToken,
  normalizeTranscriptText,
  PhraseConnectors,
  tokenizeNormalized,
  wordsShareRoot,
} from '~/modules/chat/chat-search/core/transcript/transcriptText';
import type { ClauseTokenPair } from '~/modules/chat/chat-search/core/transcript/transcriptText';
import { TranscriptSeekTitleLimit } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type {
  SectionSpan,
  TranscriptLine,
  TranscriptSection,
  TranscriptSectionMoment,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

interface SurfaceCount {
  raw: string;
  count: number;
  midSentenceUpper: number;
}

interface SectionStats {
  bucketSpread: Map<string, Set<number>>;
  lineSpread: Map<string, number>;
  rawCounts: Map<string, number>;
  openingThirdPresence: Set<string>;
  surfaceForms: Map<string, Map<string, SurfaceCount>>;
  clauses: Array<{ tokens: ClauseTokenPair[]; lineIndex: number; bucket: number }>;
  totalBuckets: number;
  speechLineCount: number;
}

interface PhraseCandidate {
  baseScore: number;
  score: number;
  bucketCount: number;
  lineCount: number;
  roots: string[];
  raw: string;
  inOpening: boolean;
  seenLines: Set<number>;
  seenBuckets: Set<number>;
}

const BucketSeconds = 35;
const WeakSpeechTopics = new Set([
  'anybody',
  'anyone',
  'anything',
  'basically',
  'everybody',
  'everyone',
  'maybe',
  'nobody',
  'nothing',
  'probably',
  'somebody',
  'someone',
  'something',
  'today',
  'tomorrow',
  'yeah',
]);

// Words that are fine inside multi-word phrases ("New York", "Hard work") but unhelpful as standalone 1-word titles.
const WeakSingleWordTitles = new Set(
  [
    'bad beautiful big classic crazy different done early easy fast fifty first forty free friends good great',
    'hard high hundred instant kind last late left length little long lot low man million minute month new',
    'next nice ninety old one part people person place point ready real right same second seventy short',
    'sixty slow small stuff thing third thirty thousand time top true twenty way week weird woke wrong year',
  ]
    .join(' ')
    .split(' '),
);

function addCount(counts: Map<string, number>, key: string, delta = 1): void {
  counts.set(key, (counts.get(key) ?? 0) + delta);
}

function recordSurfaceForm(
  surfaceForms: Map<string, Map<string, SurfaceCount>>,
  root: string,
  pair: ClauseTokenPair,
): void {
  let forms = surfaceForms.get(root);
  if (!forms) {
    forms = new Map();
    surfaceForms.set(root, forms);
  }
  const key = pair.raw;
  const hasMidUpper = pair.midSentence && /\p{Lu}/u.test(pair.raw);
  const existing = forms.get(key);
  if (existing) {
    existing.count += 1;
    if (hasMidUpper) existing.midSentenceUpper += 1;
  } else {
    forms.set(key, { raw: pair.raw, count: 1, midSentenceUpper: hasMidUpper ? 1 : 0 });
  }
}

/**
 * Renders the best observed surface form for a root directly from the captions,
 * preferring repeated mid-sentence capitalization / acronyms (e.g. "WoW", "NoPixel", "BMW").
 */
function pickObservedSurface(surfaceForms: Map<string, Map<string, SurfaceCount>>, root: string): string {
  const forms = surfaceForms.get(root);
  if (!forms) return root;

  let winner = root;
  let bestWeight = -1;
  for (const entry of forms.values()) {
    const isAcronym = entry.raw.length >= 2 && entry.raw.length <= 5 && /^[\p{Lu}\d]+$/u.test(entry.raw);
    const properBonus = entry.midSentenceUpper >= 2 ? 1.5 : entry.midSentenceUpper === 1 ? 0.6 : 0;
    const weight = entry.count + properBonus + (isAcronym ? 0.8 : 0);
    if (weight > bestWeight || (weight === bestWeight && entry.raw.length < winner.length)) {
      winner = entry.raw;
      bestWeight = weight;
    }
  }
  return winner;
}

/** Preserves observed proper casing/acronyms inside a phrase while normalizing ordinary sentence-initial caps. */
function formatObservedPhrase(tokens: ClauseTokenPair[], surfaceForms: Map<string, Map<string, SurfaceCount>>): string {
  const rendered = tokens.map((pair) => {
    const root = foldInflection(pair.norm);
    const preferred = pickObservedSurface(surfaceForms, root);
    const hasObservedCasing =
      /\p{Lu}/u.test(preferred) && (preferred.toLowerCase() === pair.norm || preferred === pair.raw);
    return hasObservedCasing ? preferred : pair.norm;
  });
  return rendered.join(' ');
}

function truncateClean(text: string, maxLength: number): string {
  const trimmed = text.trim();
  return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength - 1).trimEnd()}…` : trimmed;
}

/**
 * Scores every line inside a section by topic centrality and returns both the best extractive
 * preview and up to 3 temporally spaced key moments. Profanity downweighting is a display policy
 * applied strictly to speech sections, never to song lyrics.
 */
function selectPreviewAndMoments(
  lines: TranscriptLine[],
  lineTokens: string[][],
  firstLine: number,
  lastLine: number,
  rootScores: Map<string, number>,
  isLyricsSection: boolean,
): { preview: string; moments: TranscriptSectionMoment[] } {
  if (firstLine > lastLine) return { preview: '', moments: [] };
  const spanCount = lastLine - firstLine + 1;
  const scored: Array<{ line: TranscriptLine; score: number; third: number }> = [];

  for (let i = firstLine; i <= lastLine; i += 1) {
    const line = lines[i];
    if (!line) continue;
    const text = line.text.trim();
    if (text.length < 22) continue;

    const words = lineTokens[i] ?? [];
    if (words.length < 4) continue;

    const seen = new Set<string>();
    let topicSum = 0;
    let profanityCount = 0;

    for (const word of words) {
      if (!isLyricsSection && isProfaneToken(word)) {
        profanityCount += 1;
        continue;
      }
      if (!isLexicalToken(word)) continue;
      const root = foldInflection(word);
      if (seen.has(root)) continue;
      seen.add(root);
      topicSum += rootScores.get(root) ?? 0;
    }
    if (!seen.size) continue;

    const relPos = (i - firstLine) / spanCount;
    const third = relPos < 0.34 ? 0 : relPos < 0.67 ? 1 : 2;
    const earlyBonus = third === 0 ? 1.15 : third === 1 ? 1.0 : 0.92;
    const lengthFit = text.length >= 42 && text.length <= 155 ? 1.15 : text.length < 32 ? 0.78 : 0.95;
    const score =
      (topicSum / Math.pow(words.length, 0.45)) * earlyBonus * lengthFit * (1 / (1 + profanityCount * 0.45));

    scored.push({ line, score, third });
  }

  scored.sort((a, b) => b.score - a.score);
  const bestPreview =
    scored[0]?.line.text ??
    lines
      .slice(firstLine, Math.min(lastLine + 1, firstLine + 4))
      .map((line) => line.text.trim())
      .find((text) => text.length >= 20) ??
    lines[firstLine]?.text ??
    '';

  const pickedByThird: Array<{ line: TranscriptLine; score: number }> = [];
  for (let third = 0; third < 3; third += 1) {
    const best = scored.find(
      (entry) =>
        entry.third === third && pickedByThird.every((chosen) => Math.abs(chosen.line.start - entry.line.start) >= 20),
    );
    if (best) pickedByThird.push(best);
  }

  for (const entry of scored) {
    if (pickedByThird.length >= 3) break;
    if (pickedByThird.every((chosen) => chosen.line.id !== entry.line.id)) {
      pickedByThird.push(entry);
    }
  }

  pickedByThird.sort((a, b) => a.line.start - b.line.start);
  const moments: TranscriptSectionMoment[] = pickedByThird.map((entry) => ({
    time: entry.line.start,
    text: truncateClean(entry.line.text, 108),
  }));

  return { preview: truncateClean(bestPreview, 130), moments };
}

function selectSentenceTitle(
  title: string,
  keywords: string[],
  span: SectionSpan,
  lines: TranscriptLine[],
  lineTokens: string[][],
  previousTitle: string,
): string {
  if (keywords.length < 2) return title;
  const topics = keywords.map((keyword) => ` ${normalizeTranscriptText(keyword)} `);
  const countTopics = (text: string): number => {
    const padded = ` ${text} `;
    let count = 0;
    for (const topic of topics) {
      if (padded.includes(topic)) count += 1;
    }
    return count;
  };

  const minimum = Math.max(2, countTopics(normalizeTranscriptText(title)) + 1);
  if (minimum > topics.length) return title;
  let best = '';
  let bestCount = minimum;
  for (let i = span.firstLine; i <= span.lastLine; i += 1) {
    const line = lines[i]!;
    if (line.kind === 'lyrics' || line.start < span.start || line.end > span.end) continue;
    if (countTopics(lineTokens[i]!.join(' ')) < bestCount) continue;
    const sentences = line.text.split(/(?<=[.!?])\s+/u);
    for (const [index, sentence] of sentences.entries()) {
      if (sentence.length > TranscriptSeekTitleLimit + 1 || !/^[\p{L}\p{M}\p{N}'’ -]+[.!]$/u.test(sentence)) continue;
      const previous = lines[i - 1];
      if (!index && previous && previous.kind !== 'lyrics' && !/[.!?]$/u.test(previous.text)) continue;
      const next = sentences[index + 1] ?? lines[i + 1]?.text ?? '';
      const text = sentence.slice(0, -1);
      const normalized = normalizeTranscriptText(text);
      const count = countTopics(normalized);
      if (count < bestCount || (count === bestCount && best && text.length >= best.length)) continue;
      if (normalized === previousTitle) continue;
      const words = tokenizeNormalized(normalized);
      if (words.some(isProfaneToken) || !isChapterStatement(text, words, next)) continue;
      best = text;
      bestCount = count;
    }
  }
  return best ? capitalizeFirstLetter(best) : title;
}

function collectSectionStats(
  spans: SectionSpan[],
  lines: TranscriptLine[],
): { stats: SectionStats[]; rootSectionFreq: Map<string, number>; rootGlobalLines: Map<string, number> } {
  const stats: SectionStats[] = [];
  const rootSectionFreq = new Map<string, number>();
  const rootGlobalLines = new Map<string, number>();

  for (const span of spans) {
    const bucketSpread = new Map<string, Set<number>>();
    const lineSpread = new Map<string, number>();
    const rawCounts = new Map<string, number>();
    const openingThirdPresence = new Set<string>();
    const surfaceForms = new Map<string, Map<string, SurfaceCount>>();
    const seenInSpan = new Set<string>();
    const clauses: Array<{ tokens: ClauseTokenPair[]; lineIndex: number; bucket: number }> = [];
    const spanDuration = Math.max(1, span.end - span.start);
    const totalBuckets = Math.max(1, Math.ceil(spanDuration / BucketSeconds));
    const openingCutoffTime = span.start + spanDuration * 0.36;
    let speechLineCount = 0;

    for (let i = span.firstLine; i <= span.lastLine; i += 1) {
      const line = lines[i];
      if (!line) continue;
      if (span.kind === 'speech' && line.kind === 'lyrics') continue;
      speechLineCount += 1;

      const bucket = Math.floor(Math.max(0, line.start - span.start) / BucketSeconds);
      const seenInLine = new Set<string>();

      for (const tokens of extractRawClauses(line.text)) {
        clauses.push({ tokens, lineIndex: i, bucket });
        for (const pair of tokens) {
          if (!isLexicalToken(pair.norm)) continue;
          const root = foldInflection(pair.norm);
          addCount(rawCounts, root);
          seenInSpan.add(root);
          recordSurfaceForm(surfaceForms, root, pair);

          let buckets = bucketSpread.get(root);
          if (!buckets) {
            buckets = new Set();
            bucketSpread.set(root, buckets);
          }
          buckets.add(bucket);

          if (!seenInLine.has(root)) {
            seenInLine.add(root);
            addCount(lineSpread, root);
            addCount(rootGlobalLines, root);
            if (line.start <= openingCutoffTime) openingThirdPresence.add(root);
          }
        }
      }
    }

    for (const root of seenInSpan) addCount(rootSectionFreq, root);
    stats.push({
      bucketSpread,
      lineSpread,
      rawCounts,
      openingThirdPresence,
      surfaceForms,
      clauses,
      totalBuckets,
      speechLineCount: Math.max(1, speechLineCount),
    });
  }

  return { stats, rootSectionFreq, rootGlobalLines };
}

function extractObservedPhrases(
  clauses: Array<{ tokens: ClauseTokenPair[]; lineIndex: number; bucket: number }>,
  rootScores: Map<string, number>,
  sustainedRoots: Set<string>,
  surfaceForms: Map<string, Map<string, SurfaceCount>>,
  openingBucketLimit: number,
  topRootScore: number,
  isLyricsSection: boolean,
): PhraseCandidate[] {
  const phraseMap = new Map<string, PhraseCandidate>();

  for (const { tokens, lineIndex, bucket } of clauses) {
    for (let start = 0; start < tokens.length; start += 1) {
      const first = tokens[start]!;
      if (!isLexicalToken(first.norm)) continue;
      const firstRoot = foldInflection(first.norm);
      if (!rootScores.has(firstRoot)) continue;

      for (let len = 2; len <= Math.min(5, tokens.length - start); len += 1) {
        const slice = tokens.slice(start, start + len);
        const last = slice[slice.length - 1]!;
        if (!isLexicalToken(last.norm) || (!isLyricsSection && WeakSpeechTopics.has(last.norm))) continue;
        const lastRoot = foldInflection(last.norm);
        // Allow strong compound tails (e.g. "phone call") when the leading anchor is sustained and high-scoring.
        const lastScore = rootScores.get(lastRoot) ?? 0;
        const firstScore = rootScores.get(firstRoot) ?? 0;
        if (lastScore <= 0 && !(len === 2 && sustainedRoots.has(firstRoot) && firstScore >= topRootScore * 0.6)) {
          continue;
        }

        let valid = true;
        let connectorCount = 0;
        let rootSum = 0;
        const uniqueRoots: string[] = [];
        const phraseKeyParts: string[] = [];

        for (let j = 0; j < slice.length; j += 1) {
          const w = slice[j]!.norm;
          if ((j > 0 && w === slice[j - 1]!.norm) || (!isLyricsSection && isProfaneToken(w))) {
            valid = false;
            break;
          }
          if (isLexicalToken(w)) {
            const root = foldInflection(w);
            if (uniqueRoots.some((existing) => wordsShareRoot(existing, root))) {
              valid = false;
              break;
            }
            uniqueRoots.push(root);
            phraseKeyParts.push(root);
            rootSum += rootScores.get(root) ?? 0;
          } else if (j > 0 && j < slice.length - 1 && PhraseConnectors.has(w)) {
            connectorCount += 1;
            phraseKeyParts.push(w);
          } else {
            valid = false;
            break;
          }
        }

        const maxConnectors = len >= 4 ? 2 : 1;
        if (!valid || uniqueRoots.length < 2 || connectorCount > maxConnectors) continue;
        if (!uniqueRoots.some((root) => sustainedRoots.has(root))) continue;

        const inOpening = bucket <= openingBucketLimit;
        // Morphological activity boost: attested gerund + object phrases (e.g. "buying a new dominator", "playing WoW").
        const isGerundActivity =
          first.norm.length >= 6 &&
          first.norm.endsWith('ing') &&
          uniqueRoots.slice(1).some((r) => (rootScores.get(r) ?? 0) >= topRootScore * 0.45);
        const activityBoost = isGerundActivity ? 1.24 : 1;
        const multiAnchorBonus = uniqueRoots.length >= 3 ? 1.1 : 1;
        const baseScore = (rootSum / Math.pow(slice.length, 0.38)) * multiAnchorBonus * activityBoost;
        // Include connectors in the dedup key so "talking to chat" and "talking about chat" do not merge as repeats.
        const key = phraseKeyParts.join(' ');
        const existing = phraseMap.get(key);

        if (existing) {
          existing.seenLines.add(lineIndex);
          existing.seenBuckets.add(bucket);
          existing.lineCount = existing.seenLines.size;
          existing.bucketCount = existing.seenBuckets.size;
          existing.inOpening = existing.inOpening || inOpening;
          existing.baseScore = Math.max(existing.baseScore, baseScore);
          const spreadBoost = 1 + Math.min(1.4, (existing.bucketCount - 1) * 0.58 + (existing.lineCount - 1) * 0.22);
          existing.score = existing.baseScore * spreadBoost * (existing.inOpening ? 1.1 : 1);
        } else {
          phraseMap.set(key, {
            baseScore,
            score: baseScore * (inOpening ? 1.1 : 1),
            bucketCount: 1,
            lineCount: 1,
            roots: uniqueRoots,
            raw: formatObservedPhrase(slice, surfaceForms),
            inOpening,
            seenLines: new Set([lineIndex]),
            seenBuckets: new Set([bucket]),
          });
        }
      }
    }
  }

  return [...phraseMap.values()]
    .filter((entry) => {
      if (entry.bucketCount >= 2 || entry.lineCount >= 2) return true;
      const allSustained = entry.roots.every((root) => sustainedRoots.has(root));
      return allSustained && entry.roots.some((root) => (rootScores.get(root) ?? 0) >= topRootScore * 0.6);
    })
    .sort((a, b) => b.score - a.score);
}

function findNaturalCollocation(
  clauses: Array<{ tokens: ClauseTokenPair[] }>,
  rootA: string,
  rootB: string,
  surfaceForms: Map<string, Map<string, SurfaceCount>>,
): string | null {
  const counts = new Map<string, { count: number; tokens: ClauseTokenPair[] }>();
  let best: ClauseTokenPair[] | null = null;
  let bestCount = 0;

  const record = (slice: ClauseTokenPair[]): void => {
    const key = slice.map((p) => p.norm).join(' ');
    const next = (counts.get(key)?.count ?? 0) + 1;
    counts.set(key, { count: next, tokens: slice });
    if (next > bestCount) {
      bestCount = next;
      best = slice;
    }
  };

  for (const { tokens } of clauses) {
    for (let i = 0; i < tokens.length - 1; i += 1) {
      const p1 = tokens[i]!;
      if (!isLexicalToken(p1.norm)) continue;
      const r1 = foldInflection(p1.norm);
      const target = wordsShareRoot(r1, rootA) ? rootB : wordsShareRoot(r1, rootB) ? rootA : null;
      if (!target) continue;

      const p2 = tokens[i + 1]!;
      if (isLexicalToken(p2.norm) && wordsShareRoot(foldInflection(p2.norm), target)) {
        record([p1, p2]);
      } else if (i + 2 < tokens.length && PhraseConnectors.has(p2.norm)) {
        const p3 = tokens[i + 2]!;
        if (isLexicalToken(p3.norm) && wordsShareRoot(foldInflection(p3.norm), target)) {
          record([p1, p2, p3]);
        }
      }
    }
  }

  return best && bestCount >= 2 ? formatObservedPhrase(best, surfaceForms) : null;
}

export function labelSectionSpans(
  spans: SectionSpan[],
  lines: TranscriptLine[],
  lineTokens: string[][],
  invertedIndex: Map<string, number[]>,
): TranscriptSection[] {
  const { stats, rootSectionFreq, rootGlobalLines } = collectSectionStats(spans, lines);
  const totalSections = Math.max(1, spans.length);
  const totalVodLines = Math.max(1, lines.length);
  let previousTitle = '';

  return spans.map((span, index) => {
    const isLyricsSection = span.kind === 'lyrics';
    const {
      bucketSpread,
      lineSpread,
      rawCounts,
      openingThirdPresence,
      surfaceForms,
      clauses,
      totalBuckets,
      speechLineCount,
    } = stats[index]!;
    const rootScores = new Map<string, number>();
    const sustainedRoots = new Set<string>();
    const multiLineRoots = [...lineSpread.values()].filter((count) => count >= 2).length;
    const hasSustainedRoots = multiLineRoots >= 2;
    const openingBucketLimit = Math.floor(totalBuckets * 0.36);

    for (const [root, spread] of lineSpread) {
      const sectionDf = rootSectionFreq.get(root) ?? 1;
      const globalLines = Math.max(spread, rootGlobalLines.get(root) ?? invertedIndex.get(root)?.length ?? spread);
      const surface = pickObservedSurface(surfaceForms, root);

      // Display-boundary profanity filter applies strictly to speech section titles/keywords, never song lyrics.
      if (
        !isLyricsSection &&
        (WeakSpeechTopics.has(root) || isProfaneToken(root) || isProfaneToken(surface.toLowerCase()))
      )
        continue;

      // Corpus dispersion filter: words scattered across many sections are background speech, not chapter topics.
      const sectionRatio = sectionDf / totalSections;
      const globalRate = globalLines / totalVodLines;
      const localRate = spread / speechLineCount;
      const lift = (localRate + 0.012) / (globalRate + 0.012);
      const concentration = spread / globalLines;

      if (totalSections >= 6 && sectionRatio > 0.35 && lift < 3.8) continue;
      if (totalSections >= 6 && sectionRatio > 0.24 && lift < 3.1) continue;
      if (totalVodLines >= 80 && globalRate > 0.035 && lift < 2.8) continue;
      if (totalSections >= 6 && sectionDf >= 4 && lift < 2.1) continue;

      const rawCount = rawCounts.get(root) ?? spread;
      const buckets = bucketSpread.get(root)?.size ?? 1;
      const idf = Math.min(2.2, Math.pow(Math.log((totalSections + 1) / (sectionDf + 0.5)) + 0.85, 0.65));
      const coverage = buckets * 1.15 + spread * 0.55 + Math.min(1.0, (rawCount - spread) * 0.15);
      const tf = Math.pow(coverage, 0.88);
      const specificityPenalty =
        totalSections >= 6 && sectionRatio > 0.18 ? Math.max(0.2, Math.pow(1 - sectionRatio, 1.35)) : 1;
      const liftFactor = Math.min(2.4, Math.pow(lift, 0.48)) * (0.78 + Math.min(0.45, concentration * 0.5));
      const singleLinePenalty = hasSustainedRoots && spread < 2 ? 0.25 : 1;
      const openingBonus = openingThirdPresence.has(root) && spread >= 2 ? 1.12 : 1;

      rootScores.set(root, tf * idf * liftFactor * specificityPenalty * singleLinePenalty * openingBonus);
      if (buckets >= 2 || spread >= 2 || (!hasSustainedRoots && rawCount >= 2)) sustainedRoots.add(root);
    }

    const rankedRoots = [...rootScores.entries()]
      .filter(([root]) => !hasSustainedRoots || sustainedRoots.has(root))
      .sort((a, b) => b[1] - a[1]);
    const topRootScore = rankedRoots[0]?.[1] ?? 0;
    const topRootBuckets = rankedRoots[0] ? (bucketSpread.get(rankedRoots[0][0])?.size ?? 1) : 0;
    const topRootLines = rankedRoots[0] ? (lineSpread.get(rankedRoots[0][0]) ?? 0) : 0;

    const rankedPhrases = extractObservedPhrases(
      clauses,
      rootScores,
      sustainedRoots,
      surfaceForms,
      openingBucketLimit,
      topRootScore,
      isLyricsSection,
    );

    // The first display row may include cues from before an exact event boundary.
    const previewStart =
      span.firstLine < span.lastLine && lines[span.firstLine]!.start < span.start ? span.firstLine + 1 : span.firstLine;
    const { preview, moments } = selectPreviewAndMoments(
      lines,
      lineTokens,
      previewStart,
      span.lastLine,
      rootScores,
      isLyricsSection,
    );

    const keywords: string[] = [];
    const keywordRoots: string[] = [];
    const addKeyword = (label: string, roots: string[]): void => {
      if (keywords.length >= 4) return;
      if (roots.every((root) => keywordRoots.some((existing) => wordsShareRoot(existing, root)))) return;
      keywords.push(capitalizeFirstLetter(label));
      keywordRoots.push(...roots);
    };

    const isPostIntroStart = index === 1 && !isLyricsSection && spans[0]?.kind === 'lyrics';

    let title = 'General conversation';

    if (index === 0 && isLyricsSection) {
      title = 'Intro song';
      addKeyword('Intro song', ['intro']);
    } else if (isLyricsSection) {
      const theme = rankedPhrases.find((entry) => entry.bucketCount >= 2 || entry.lineCount >= 2);
      title = theme && theme.raw.length <= 24 ? `Song · ${theme.raw}` : 'Music and lyrics';
      addKeyword('Song lyrics', ['lyrics']);
      if (theme) addKeyword(theme.raw, theme.roots);
    } else if (isPostIntroStart) {
      const topPhrase = rankedPhrases.find((entry) => entry.lineCount >= 2 && entry.raw.length <= 24);
      title = topPhrase ? `Stream start and ${topPhrase.raw}` : 'Stream start';
      addKeyword('Stream start', ['stream']);
      if (topPhrase) addKeyword(topPhrase.raw, topPhrase.roots);
    } else {
      const bestPhrase = rankedPhrases[0];
      const topSustained = rankedRoots.filter(
        ([root]) => (bucketSpread.get(root)?.size ?? 0) >= 2 || (lineSpread.get(root) ?? 0) >= 3,
      );

      if (
        bestPhrase &&
        (bestPhrase.bucketCount >= 2 ||
          bestPhrase.lineCount >= 2 ||
          (bestPhrase.inOpening &&
            topSustained.slice(0, 2).some(([topRoot]) => bestPhrase.roots.some((r) => wordsShareRoot(r, topRoot)))))
      ) {
        addKeyword(bestPhrase.raw, bestPhrase.roots);
        const secondPhrase = /\band\b/u.test(bestPhrase.raw)
          ? undefined
          : rankedPhrases.find(
              (entry) =>
                entry.bucketCount >= 2 &&
                !/\band\b/u.test(entry.raw) &&
                entry.roots.every((root) => !bestPhrase.roots.some((used) => wordsShareRoot(used, root))) &&
                entry.score >= bestPhrase.score * 0.65 &&
                bestPhrase.raw.length + entry.raw.length <= 36,
            );

        title = capitalizeFirstLetter(bestPhrase.raw);
        if (secondPhrase) {
          addKeyword(secondPhrase.raw, secondPhrase.roots);
          if (secondPhrase.inOpening && secondPhrase.lineCount >= 3) title += ` and ${secondPhrase.raw}`;
        }
      } else if (topRootBuckets >= 2 || topRootLines >= 3) {
        const chosenRoots: string[] = [];
        for (const [root, score] of rankedRoots) {
          if (chosenRoots.length >= 2) break;
          if (!isLyricsSection && WeakSingleWordTitles.has(root)) continue;
          if (chosenRoots.some((existing) => wordsShareRoot(existing, root))) continue;
          const buckets = bucketSpread.get(root)?.size ?? 0;
          const spread = lineSpread.get(root) ?? 0;
          if (chosenRoots.length === 1 && ((buckets < 2 && spread < 3) || score < topRootScore * 0.62)) break;
          chosenRoots.push(root);
        }

        if (chosenRoots.length === 2) {
          const collocation = findNaturalCollocation(clauses, chosenRoots[0]!, chosenRoots[1]!, surfaceForms);
          if (collocation) {
            addKeyword(collocation, chosenRoots);
            title = capitalizeFirstLetter(collocation);
          } else {
            const labels = chosenRoots.map((root) => pickObservedSurface(surfaceForms, root));
            addKeyword(labels[0]!, [chosenRoots[0]!]);
            addKeyword(labels[1]!, [chosenRoots[1]!]);
            title = capitalizeFirstLetter(labels[0]!);
          }
        } else if (chosenRoots.length === 1) {
          const label = pickObservedSurface(surfaceForms, chosenRoots[0]!);
          addKeyword(label, [chosenRoots[0]!]);
          title = capitalizeFirstLetter(label);
        }
      }
    }

    for (const [root] of rankedRoots) {
      if (keywords.length >= 4) break;
      if ((lineSpread.get(root) ?? 0) < 2 && keywords.length >= 2) break;
      addKeyword(pickObservedSurface(surfaceForms, root), [root]);
    }

    if (!isLyricsSection && !isPostIntroStart) {
      const phrase = rankedPhrases[0];
      const repeatedActivity =
        phrase &&
        phrase.lineCount >= 2 &&
        /^[a-z]{3,}ing\s+/iu.test(phrase.raw) &&
        title.toLowerCase().startsWith(phrase.raw.toLowerCase());
      if (span.actionTitle && (span.actionDirect || !repeatedActivity)) title = span.actionTitle;

      const explicitAction = span.actionDirect && isSpecificChapterAction(title);
      if (!explicitAction && !repeatedActivity) {
        title = selectSentenceTitle(title, keywords, span, lines, lineTokens, previousTitle);
      }
    }
    previousTitle = normalizeTranscriptText(title);

    return {
      id: `section-${index}`,
      index,
      start: span.start,
      end: span.end,
      kind: span.kind,
      title,
      preview,
      keywords,
      moments,
      firstLine: span.firstLine,
      lastLine: span.lastLine,
    };
  });
}
