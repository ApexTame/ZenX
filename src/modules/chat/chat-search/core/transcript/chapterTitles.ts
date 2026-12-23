import { Determiners, Negations, Particles } from '~/modules/chat/chat-search/core/transcript/chapterVocabulary';
import type { Action, Vocabulary } from '~/modules/chat/chat-search/core/transcript/chapterVocabulary';
import { isContentWord } from '~/modules/chat/chat-search/core/transcript/chapterTopics';
import type { SpokenWord, Topic, TopicMention } from '~/modules/chat/chat-search/core/transcript/chapterTopics';
import { capitalizeFirstLetter } from '~/modules/chat/chat-search/core/transcript/transcriptText';
import { TranscriptSeekTitleLimit } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

export interface ActionMention {
  action: Action;
  isGerund: boolean;
  topic: Topic;
  /** "up" in "picking up the truck". */
  particle: string;
  preposition: string;
  article: string;
  time: number;
}

export interface RankedTopic {
  topic: Topic;
  score: number;
  count: number;
}

export interface ChapterTitle {
  title: string;
  keywords: string[];
}

interface RankedAction {
  label: string;
  topic: Topic;
  score: number;
}

const MaxLinkWords = 4;
const MaxKeywords = 5;
const MinTopicScore = 2.2;
const ClearActionTopics = 3;
const ScatteredWeight = 0.6;
const KindWeight = { name: 1.6, phrase: 1.5, noun: 1 } as const;

function isNegation(spoken: SpokenWord | undefined): boolean {
  return spoken !== undefined && (Negations.has(spoken.word) || /n['’]t$/iu.test(spoken.raw));
}

/** Finds spoken actions with a known object: "raiding the pawn shop", "go to Waffle House". */
export function findActionMentions(
  words: SpokenWord[],
  mentions: TopicMention[],
  vocabulary: Vocabulary,
): ActionMention[] {
  const mentionAt = new Map(mentions.map((mention) => [mention.from, mention]));
  const actions: ActionMention[] = [];

  for (const [index, spoken] of words.entries()) {
    const action = vocabulary.actions.get(spoken.word);
    if (!action || spoken.isLyrics) continue;
    // "The build" and "my run" are nouns.
    if (Determiners.has(words[index - 1]?.word ?? '')) continue;
    if ([1, 2, 3].some((distance) => isNegation(words[index - distance]))) continue;

    let article = '';
    let preposition = '';
    const following = words[index + 1]?.word ?? '';
    const particle = Particles.has(following) ? following : '';
    for (let next = index + 1; next <= index + 1 + MaxLinkWords; next += 1) {
      const word = words[next];
      if (!word || word.startsSentence) break;
      const mention = mentionAt.get(next);
      if (mention) {
        if (action.needsPreposition && !preposition) break;
        // The object was cut short when another content word follows, as in "the Christmas (tree)".
        const after = words[mention.to];
        const isPartial = after && !after.startsSentence && isContentWord(after.word, vocabulary);
        if (!isPartial) {
          const isGerund = spoken.word === action.gerund;
          actions.push({ action, isGerund, topic: mention.topic, particle, preposition, article, time: spoken.time });
        }
        break;
      }
      if (action.prepositions.has(word.word) && !preposition) preposition = word.word;
      else if (Determiners.has(word.word)) article ||= /^(?:an?|another)$/u.test(word.word) ? 'a' : 'the';
      else if (!Particles.has(word.word)) break;
    }
  }
  return actions;
}

/** Treats "cheese" and "cheese wheel", or "China" and "Chinese", as the same subject. */
function isRelated(a: Topic, b: Topic): boolean {
  return a.words.some((first) =>
    b.words.some((second) => {
      if (first === second) return true;
      const shorter = Math.min(first.length, second.length);
      const stem = Math.max(4, shorter - 1);
      return shorter >= 4 && first.slice(0, stem) === second.slice(0, stem);
    }),
  );
}

/** Uses the wording heard most often for one action and object. */
function describeAction(mentions: ActionMention[]): string {
  const { action, topic } = mentions[0]!;
  const wordings = new Map<string, number>();
  for (const { particle, preposition, article } of mentions) {
    const wording = `${particle}|${preposition}|${article}`;
    wordings.set(wording, (wordings.get(wording) ?? 0) + 1);
  }
  // Captions drop articles, so any wording that kept one wins, except before a name.
  const keepsArticle = (wording: string): number => Number(topic.kind !== 'name' && !wording.endsWith('|'));
  const [best] = [...wordings].sort((a, b) => keepsArticle(b[0]) - keepsArticle(a[0]) || b[1] - a[1])[0]!;
  const [particle, preposition, spokenArticle] = best.split('|');

  const isPlural = /[^s]s$/u.test(topic.label);
  let article = spokenArticle || topic.article;
  if (topic.kind === 'name' && topic.words.length === 1) article = topic.article;
  if (isPlural && article === 'a') article = '';
  if (article === 'a' && /^[aeiou]/iu.test(topic.label)) article = 'an';
  return [action.gerund, particle, preposition, article, topic.label].filter(Boolean).join(' ');
}

function rankActions(actions: ActionMention[], topics: RankedTopic[], vocabulary: Vocabulary): RankedAction[] {
  const groups = new Map<string, ActionMention[]>();
  for (const action of actions) {
    const key = `${action.action.root}:${action.topic.id}`;
    const group = groups.get(key);
    if (group) group.push(action);
    else groups.set(key, [action]);
  }

  const ranked: RankedAction[] = [];
  for (const group of groups.values()) {
    const { topic, action } = group[0]!;
    const support = topics.find((entry) => entry.topic === topic);
    if (!support) continue;
    // An action heard once is often a passing remark or a misheard caption.
    const { root, gerund } = action;
    const isTypical = vocabulary.spread.isClustered(root) || vocabulary.spread.isClustered(gerund);
    const isClear =
      (isTypical || group.some(({ isGerund, preposition }) => isGerund && preposition)) &&
      support.count >= 3 &&
      topics.indexOf(support) < ClearActionTopics;
    if (new Set(group.map(({ time }) => Math.floor(time / 4))).size < 2 && !isClear) continue;
    const label = describeAction(group);
    if (label.length > TranscriptSeekTitleLimit) continue;
    ranked.push({ label, topic, score: support.score * (1.1 + Math.min(4, group.length) * 0.2) });
  }
  return ranked.sort((a, b) => b.score - a.score);
}

/** Ranks topics by how much more often they come up in this chapter than in the rest of the stream. */
export function rankTopics(
  counts: Map<Topic, number>,
  streamCounts: Map<Topic, number>,
  chapterShare: number,
): RankedTopic[] {
  const ranked: RankedTopic[] = [];
  for (const [topic, count] of counts) {
    const expected = Math.max(0.05, streamCounts.get(topic)! * chapterShare);
    const lift = Math.log(count / expected);
    if (lift <= 0.15 || (count < 2 && topic.kind !== 'phrase')) continue;
    ranked.push({
      topic,
      count,
      score: count * lift * KindWeight[topic.kind] * (topic.isScattered ? ScatteredWeight : 1),
    });
  }
  return ranked.sort((a, b) => b.score - a.score);
}

/** Names a chapter after its strongest supported action or topic. `usedTitles` keeps titles distinct. */
export function createChapterTitle(
  topics: RankedTopic[],
  actions: ActionMention[],
  vocabulary: Vocabulary,
  usedTitles: Set<string>,
): ChapterTitle | null {
  const main = topics[0];
  if (!main || main.score < MinTopicScore) return null;

  const action = rankActions(actions, topics, vocabulary)[0];
  const usesAction = action !== undefined && action.score >= main.score * 0.55;
  const subject = usesAction ? action.topic : main.topic;
  const base = usesAction ? action.label : main.topic.label;
  const separator = usesAction ? ' · ' : ' and ';

  const others = topics.filter(({ topic }) => !isRelated(topic, subject));
  // Two loose nouns rarely explain a chapter together, so a second noun needs more support.
  const strong = others.filter(({ topic, score }) => score >= main.score * (topic.kind === 'noun' ? 0.6 : 0.4));
  const second = strong.find(({ topic }) => topic.kind === 'name') ?? strong[0];
  const options = [second, ...others.slice(0, 4)].flatMap((entry) =>
    entry ? [`${base}${separator}${entry.topic.label}`] : [],
  );
  if (second) options.push(base);
  else options.unshift(base);

  const fitting = options.filter((option) => option.length <= TranscriptSeekTitleLimit).map(capitalizeFirstLetter);
  const title = fitting.find((option) => !usedTitles.has(option)) ?? fitting[0] ?? capitalizeFirstLetter(base);
  usedTitles.add(title);

  const keywords: string[] = [];
  const keywordTopics: Topic[] = [];
  for (const { topic } of topics) {
    if (keywords.length === MaxKeywords) break;
    if (keywordTopics.some((other) => isRelated(other, topic))) continue;
    keywords.push(capitalizeFirstLetter(topic.label));
    keywordTopics.push(topic);
  }
  return { title, keywords };
}
