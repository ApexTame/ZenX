import {
  ActionLeadVerbs,
  CompoundEdgeWords,
  formatPhraseWords,
  hasProperCasing,
  IntentLeadInWords,
  isContentToken,
  isGreetingLine,
  isLikelyAsrGarble,
  isPhraseEndToken,
  PhraseConnectors,
  ProfanityWords,
  stemsOverlap,
  stemWord,
  WeakEdgeWords,
} from '~/modules/chat/chat-search/core/transcript/transcriptLexicon';
import type {
  TranscriptLine,
  TranscriptSection,
  TranscriptSectionKind,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { normalizeTranscriptText, tokenizeNormalized } from '~/modules/chat/chat-search/core/transcript/vttParser';

export interface SectionSpan {
  start: number;
  end: number;
  firstLine: number;
  lastLine: number;
  kind: TranscriptSectionKind;
}

interface SectionStats {
  lineSpread: Map<string, number>;
  rawCounts: Map<string, number>;
  earlyPresence: Set<string>;
  surfaceForms: Map<string, Map<string, number>>;
  clauses: Array<{ words: string[]; lineIndex: number }>;
}

interface PhraseCandidate {
  score: number;
  lineCount: number;
  stems: string[];
  raw: string;
  isAction: boolean;
  seenLines: Set<number>;
}

function addCount(counts: Map<string, number>, key: string, delta = 1): void {
  counts.set(key, (counts.get(key) ?? 0) + delta);
}

function pickSurfaceWord(surfaceForms: Map<string, Map<string, number>>, stem: string): string {
  const forms = surfaceForms.get(stem);
  if (!forms) return stem;

  let winner = stem;
  let bestWeight = -1;
  for (const [form, count] of forms) {
    const weight = count + (hasProperCasing(form) ? 0.5 : 0);
    if (weight > bestWeight || (weight === bestWeight && form.length < winner.length)) {
      winner = form;
      bestWeight = weight;
    }
  }
  return winner;
}

function buildExtractivePreview(
  lines: TranscriptLine[],
  firstLine: number,
  lastLine: number,
  stemScores: Map<string, number>,
): string {
  const spanCount = Math.max(1, lastLine - firstLine + 1);
  let bestText = '';
  let bestScore = -1;

  for (let i = firstLine; i <= lastLine; i += 1) {
    const text = lines[i]?.text.trim() ?? '';
    if (text.length < 22) continue;

    const words = tokenizeNormalized(normalizeTranscriptText(text));
    if (words.length < 4) continue;

    const seen = new Set<string>();
    let topicSum = 0;
    let profanityCount = 0;

    for (const word of words) {
      if (ProfanityWords.has(word)) {
        profanityCount += 1;
        continue;
      }
      if (!isContentToken(word)) continue;
      const stem = stemWord(word);
      if (seen.has(stem)) continue;
      seen.add(stem);
      topicSum += stemScores.get(stem) ?? 0;
    }
    if (!seen.size) continue;

    const relPos = (i - firstLine) / spanCount;
    const earlyBonus = relPos <= 0.35 ? 1.15 : relPos <= 0.65 ? 1.0 : 0.9;
    const lengthFit = text.length >= 45 && text.length <= 150 ? 1.12 : text.length < 35 ? 0.78 : 0.96;
    const score =
      (topicSum / Math.pow(words.length, 0.45)) * earlyBonus * lengthFit * (1 / (1 + profanityCount * 0.45));

    if (score > bestScore) {
      bestScore = score;
      bestText = text;
    }
  }

  const fallback =
    bestText ||
    lines
      .slice(firstLine, Math.min(lastLine + 1, firstLine + 4))
      .map((line) => line.text.trim())
      .find((text) => text.length >= 20) ||
    lines[firstLine]?.text.trim() ||
    '';

  return fallback.length > 130 ? `${fallback.slice(0, 128).trimEnd()}…` : fallback;
}

function findNaturalCollocation(clauses: Array<{ words: string[] }>, stemA: string, stemB: string): string | null {
  const counts = new Map<string, number>();
  let best: string | null = null;
  let bestCount = 0;

  const record = (phrase: string): void => {
    const nextCount = (counts.get(phrase) ?? 0) + 1;
    counts.set(phrase, nextCount);
    if (nextCount > bestCount) {
      bestCount = nextCount;
      best = phrase;
    }
  };

  for (const { words } of clauses) {
    for (let i = 0; i < words.length - 1; i += 1) {
      const w1 = words[i]!;
      if (!isContentToken(w1)) continue;
      const s1 = stemWord(w1);
      const target = stemsOverlap(s1, stemA) ? stemB : stemsOverlap(s1, stemB) ? stemA : null;
      if (!target) continue;

      const w2 = words[i + 1]!;
      if (isContentToken(w2) && stemsOverlap(stemWord(w2), target)) {
        record(`${w1} ${w2}`);
      } else if (i + 2 < words.length && PhraseConnectors.has(w2)) {
        const w3 = words[i + 2]!;
        if (isContentToken(w3) && stemsOverlap(stemWord(w3), target)) record(`${w1} ${w2} ${w3}`);
      }
    }
  }

  return best;
}

function collectSectionStats(
  spans: SectionSpan[],
  lines: TranscriptLine[],
  globalWordLineFreq: Map<string, number>,
): { stats: SectionStats[]; stemDocFreq: Map<string, number> } {
  const stats: SectionStats[] = [];
  const stemDocFreq = new Map<string, number>();

  for (const span of spans) {
    const lineSpread = new Map<string, number>();
    const rawCounts = new Map<string, number>();
    const earlyPresence = new Set<string>();
    const surfaceForms = new Map<string, Map<string, number>>();
    const seenInSpan = new Set<string>();
    const clauses: Array<{ words: string[]; lineIndex: number }> = [];
    const earlyCutoff = span.firstLine + Math.ceil(Math.max(1, span.lastLine - span.firstLine + 1) * 0.4);

    for (let i = span.firstLine; i <= span.lastLine; i += 1) {
      const seenInLine = new Set<string>();
      for (const clause of (lines[i]?.text ?? '').split(/[.!?,;]+/u)) {
        const words = tokenizeNormalized(normalizeTranscriptText(clause));
        if (words.length) clauses.push({ words, lineIndex: i });

        for (const word of words) {
          if (!isContentToken(word) || isLikelyAsrGarble(word, globalWordLineFreq.get(word) ?? 1)) continue;
          const stem = stemWord(word);
          addCount(rawCounts, stem);
          seenInSpan.add(stem);

          if (!seenInLine.has(stem)) {
            seenInLine.add(stem);
            addCount(lineSpread, stem);
            if (i <= earlyCutoff) earlyPresence.add(stem);
          }

          let forms = surfaceForms.get(stem);
          if (!forms) {
            forms = new Map();
            surfaceForms.set(stem, forms);
          }
          addCount(forms, word);
        }
      }
    }

    for (const stem of seenInSpan) addCount(stemDocFreq, stem);
    stats.push({ lineSpread, rawCounts, earlyPresence, surfaceForms, clauses });
  }

  return { stats, stemDocFreq };
}

function extractGroundedPhrases(
  clauses: Array<{ words: string[]; lineIndex: number }>,
  stemScores: Map<string, number>,
  sustainedStems: Set<string>,
  globalWordLineFreq: Map<string, number>,
  topStemScore: number,
): PhraseCandidate[] {
  const phraseMap = new Map<string, PhraseCandidate>();

  for (const { words, lineIndex } of clauses) {
    for (let start = 0; start < words.length; start += 1) {
      const first = words[start]!;
      if (!isContentToken(first) || WeakEdgeWords.has(first)) continue;
      const firstStem = stemWord(first);
      if (!stemScores.has(firstStem)) continue;

      const prev = start > 0 ? words[start - 1]! : '';
      const prevPrev = start > 1 ? words[start - 2]! : '';
      const precededByIntent = IntentLeadInWords.has(prev) || (prev === 'to' && IntentLeadInWords.has(prevPrev));

      for (let len = 2; len <= Math.min(4, words.length - start); len += 1) {
        const slice = words.slice(start, start + len);
        const last = slice[slice.length - 1]!;
        if (!isPhraseEndToken(last) || WeakEdgeWords.has(last)) continue;
        if (isContentToken(last) && !stemScores.has(stemWord(last))) continue;

        let valid = true;
        let connectorCount = 0;
        let contentCount = 0;
        let stemSum = 0;
        const uniqueStems: string[] = [];

        for (let j = 0; j < slice.length; j += 1) {
          const w = slice[j]!;
          if ((j > 0 && w === slice[j - 1]) || ProfanityWords.has(w)) {
            valid = false;
            break;
          }
          if (isContentToken(w)) {
            if (isLikelyAsrGarble(w, globalWordLineFreq.get(w) ?? 1)) {
              valid = false;
              break;
            }
            const stem = stemWord(w);
            if (uniqueStems.some((existing) => stemsOverlap(existing, stem))) {
              valid = false;
              break;
            }
            uniqueStems.push(stem);
            contentCount += 1;
            stemSum += stemScores.get(stem) ?? 0;
          } else if (j === slice.length - 1 && CompoundEdgeWords.has(w)) {
            uniqueStems.push(w);
            stemSum += (stemScores.get(firstStem) ?? 0) * 0.45;
          } else if (j > 0 && j < slice.length - 1 && PhraseConnectors.has(w)) {
            connectorCount += 1;
          } else {
            valid = false;
            break;
          }
        }

        if (!valid || uniqueStems.length < 2 || contentCount < 1 || connectorCount > 1) continue;
        if (contentCount === 1 && !sustainedStems.has(firstStem)) continue;
        if (!uniqueStems.some((stem) => sustainedStems.has(stem))) continue;

        const isAction = ActionLeadVerbs.has(first) || precededByIntent;
        const actionBoost = ActionLeadVerbs.has(first) ? 1.24 : precededByIntent ? 1.14 : 1;
        const baseScore = (stemSum / Math.pow(slice.length, 0.34)) * (uniqueStems.length >= 3 ? 1.08 : 1) * actionBoost;
        const key = uniqueStems.join(' ');
        const existing = phraseMap.get(key);

        if (existing) {
          existing.seenLines.add(lineIndex);
          existing.lineCount = existing.seenLines.size;
          existing.isAction = existing.isAction || isAction;
          existing.score = Math.max(existing.score, baseScore) * (1 + Math.min(1.0, (existing.lineCount - 1) * 0.48));
        } else {
          phraseMap.set(key, {
            score: baseScore,
            lineCount: 1,
            stems: uniqueStems,
            raw: slice.join(' '),
            isAction,
            seenLines: new Set([lineIndex]),
          });
        }
      }
    }
  }

  return [...phraseMap.values()]
    .filter((entry) => {
      if (entry.lineCount >= 2) return true;
      const contentStems = entry.stems.filter((stem) => !CompoundEdgeWords.has(stem));
      const allSustained = contentStems.length > 0 && contentStems.every((stem) => sustainedStems.has(stem));
      if (allSustained && contentStems.some((stem) => (stemScores.get(stem) ?? 0) >= topStemScore * 0.5)) return true;
      return entry.isAction && contentStems.some((stem) => (stemScores.get(stem) ?? 0) >= topStemScore * 0.62);
    })
    .sort((a, b) => b.score - a.score);
}

function joinFacets(facets: string[]): string {
  if (facets.length === 1) return formatPhraseWords(facets[0]!, true);
  if (facets.length === 2) return `${formatPhraseWords(facets[0]!, true)} and ${formatPhraseWords(facets[1]!, false)}`;
  return `${formatPhraseWords(facets[0]!, true)}, ${formatPhraseWords(facets[1]!, false)} and ${formatPhraseWords(facets[2]!, false)}`;
}

export function labelSectionSpans(spans: SectionSpan[], lines: TranscriptLine[]): TranscriptSection[] {
  const globalWordLineFreq = new Map<string, number>();
  for (const line of lines) {
    const seen = new Set<string>();
    for (const word of tokenizeNormalized(normalizeTranscriptText(line.text))) {
      if (!isContentToken(word) || seen.has(word)) continue;
      seen.add(word);
      addCount(globalWordLineFreq, word);
    }
  }

  const { stats, stemDocFreq } = collectSectionStats(spans, lines, globalWordLineFreq);
  const totalSections = Math.max(1, spans.length);
  const usedGlobalStems = new Map<string, number>();

  return spans.map((span, index) => {
    const { lineSpread, rawCounts, earlyPresence, surfaceForms, clauses } = stats[index]!;
    const stemScores = new Map<string, number>();
    const sustainedStems = new Set<string>();
    const hasSustainedStems = [...lineSpread.values()].filter((count) => count >= 2).length >= 2;

    for (const [stem, spread] of lineSpread) {
      const df = stemDocFreq.get(stem) ?? 1;
      if (totalSections >= 5 && df / totalSections > 0.7) continue;

      const surface = pickSurfaceWord(surfaceForms, stem);
      const rawCount = rawCounts.get(stem) ?? spread;
      const globalLines = globalWordLineFreq.get(surface) ?? spread;
      const idf = Math.pow(Math.log((totalSections + 1) / (df + 0.5)) + 0.85, 0.72);
      const tf = Math.pow(spread + Math.min(1.2, (rawCount - spread) * 0.22), 0.92);
      const lengthBonus = Math.min(1.12, 0.9 + Math.min(stem.length, 8) * 0.028);
      const repeatPenalty = 1 / (1 + (usedGlobalStems.get(stem) ?? 0) * 0.18);
      const singleLinePenalty = hasSustainedStems && spread < 2 ? 0.28 : 1;
      const rarePenalty = globalLines <= 1 && spread <= 1 && !hasProperCasing(surface) ? 0.35 : 1;
      const earlyBonus = earlyPresence.has(stem) && spread >= 2 ? 1.08 : 1;

      stemScores.set(stem, tf * idf * lengthBonus * repeatPenalty * singleLinePenalty * rarePenalty * earlyBonus);
      if (spread >= 2 || (!hasSustainedStems && rawCount >= 2)) sustainedStems.add(stem);
    }

    const rankedStems = [...stemScores.entries()]
      .filter(([stem]) => !hasSustainedStems || sustainedStems.has(stem))
      .sort((a, b) => b[1] - a[1]);
    const topStemScore = rankedStems[0]?.[1] ?? 0;
    const rankedPhrases = extractGroundedPhrases(clauses, stemScores, sustainedStems, globalWordLineFreq, topStemScore);
    const preview = buildExtractivePreview(lines, span.firstLine, span.lastLine, stemScores);

    const keywords: string[] = [];
    const keywordStems: string[] = [];
    const addKeyword = (label: string, stems: string[]): void => {
      if (keywords.length >= 4) return;
      if (stems.every((stem) => keywordStems.some((existing) => stemsOverlap(existing, stem)))) return;
      keywords.push(formatPhraseWords(label, true));
      keywordStems.push(...stems);
    };

    const coveredStems: string[] = [];
    const hasOverlap = (stem: string): boolean => coveredStems.some((existing) => stemsOverlap(existing, stem));
    const markUsed = (stems: string[]): void => {
      for (const stem of stems) {
        coveredStems.push(stem);
        addCount(usedGlobalStems, stem);
      }
    };

    const prevSpan = index > 0 ? spans[index - 1] : undefined;
    const isIntroSong = index === 0 && span.kind === 'lyrics';
    const isStreamStart =
      index === 1 &&
      span.kind === 'speech' &&
      prevSpan?.kind === 'lyrics' &&
      lines
        .slice(span.firstLine, Math.min(span.lastLine + 1, span.firstLine + 5))
        .some((line) => isGreetingLine(line.text));

    let title: string;

    if (isIntroSong) {
      title = 'Intro song';
      addKeyword('Intro song', ['intro']);
    } else if (span.kind === 'lyrics') {
      const theme = rankedPhrases[0]?.raw;
      title = theme && theme.length <= 24 ? `Song · ${formatPhraseWords(theme, false)}` : 'Music and lyrics';
      addKeyword('Song lyrics', ['lyrics']);
      if (theme) addKeyword(theme, rankedPhrases[0]!.stems);
    } else if (isStreamStart) {
      const topPhrase = rankedPhrases.find((entry) => entry.lineCount >= 2 && entry.raw.length <= 24);
      title = topPhrase ? `Stream start and ${formatPhraseWords(topPhrase.raw, false)}` : 'Stream start and setup';
      addKeyword('Stream start', ['stream']);
      if (topPhrase) addKeyword(topPhrase.raw, topPhrase.stems);
    } else {
      const bestPhrase = rankedPhrases[0];
      const strongTopicStems: string[] = [];
      for (const [stem] of rankedStems) {
        if (strongTopicStems.length >= 3) break;
        if ((lineSpread.get(stem) ?? 0) < 2) continue;
        if (!strongTopicStems.some((existing) => stemsOverlap(existing, stem))) strongTopicStems.push(stem);
      }

      const coversTopTwo =
        bestPhrase !== undefined &&
        strongTopicStems.slice(0, 2).some((topStem) => bestPhrase.stems.some((stem) => stemsOverlap(stem, topStem)));

      if (bestPhrase && (bestPhrase.lineCount >= 2 || coversTopTwo || strongTopicStems.length < 2)) {
        markUsed(bestPhrase.stems);
        addKeyword(bestPhrase.raw, bestPhrase.stems);

        const hasAnd = /\band\b/u.test(bestPhrase.raw);
        const secondPhrase = hasAnd
          ? undefined
          : rankedPhrases.find(
              (entry) =>
                entry.lineCount >= 2 &&
                !/\band\b/u.test(entry.raw) &&
                entry.stems.every((stem) => !hasOverlap(stem)) &&
                entry.score >= bestPhrase.score * 0.58 &&
                bestPhrase.raw.length + entry.raw.length <= 36,
            );

        if (secondPhrase) {
          markUsed(secondPhrase.stems);
          addKeyword(secondPhrase.raw, secondPhrase.stems);
          title = joinFacets([bestPhrase.raw, secondPhrase.raw]);
        } else {
          const extra = hasAnd
            ? undefined
            : rankedStems.find(
                ([stem, score]) =>
                  !hasOverlap(stem) && (lineSpread.get(stem) ?? 0) >= 2 && score >= topStemScore * 0.62,
              );
          if (extra && bestPhrase.raw.split(' ').length <= 2 && bestPhrase.raw.length <= 20) {
            const surface = pickSurfaceWord(surfaceForms, extra[0]);
            markUsed([extra[0]]);
            addKeyword(surface, [extra[0]]);
            title = joinFacets([bestPhrase.raw, surface]);
          } else {
            title = formatPhraseWords(bestPhrase.raw, true);
          }
        }
      } else {
        const chosenStems: string[] = [];
        for (const [stem] of rankedStems) {
          if (chosenStems.length >= 3) break;
          if (chosenStems.some((existing) => stemsOverlap(existing, stem))) continue;
          if (chosenStems.length >= 2 && (lineSpread.get(stem) ?? 0) < 2) break;
          chosenStems.push(stem);
        }

        const facets: Array<{ label: string; stems: string[] }> = [];
        const fused = new Set<number>();
        for (let a = 0; a < chosenStems.length; a += 1) {
          if (fused.has(a)) continue;
          let paired = false;
          for (let b = a + 1; b < chosenStems.length; b += 1) {
            if (fused.has(b)) continue;
            const collocation = findNaturalCollocation(clauses, chosenStems[a]!, chosenStems[b]!);
            if (collocation) {
              facets.push({ label: collocation, stems: [chosenStems[a]!, chosenStems[b]!] });
              fused.add(a);
              fused.add(b);
              paired = true;
              break;
            }
          }
          if (!paired) {
            facets.push({ label: pickSurfaceWord(surfaceForms, chosenStems[a]!), stems: [chosenStems[a]!] });
            fused.add(a);
          }
        }

        markUsed(chosenStems);
        for (const facet of facets) addKeyword(facet.label, facet.stems);
        title = facets.length ? joinFacets(facets.map((facet) => facet.label)) : `Section ${index + 1}`;
      }
    }

    for (const [stem] of rankedStems) {
      if (keywords.length >= 4) break;
      if ((lineSpread.get(stem) ?? 0) < 2 && keywords.length >= 2) break;
      addKeyword(pickSurfaceWord(surfaceForms, stem), [stem]);
    }

    return {
      id: `section-${index}`,
      index,
      start: span.start,
      end: span.end,
      kind: span.kind,
      title,
      preview,
      keywords,
      firstLine: span.firstLine,
      lastLine: span.lastLine,
    };
  });
}
