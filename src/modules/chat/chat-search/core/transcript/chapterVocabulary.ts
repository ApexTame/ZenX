import { isProfaneToken } from '~/modules/chat/chat-search/core/transcript/profanityFilter';
import type { SpokenWord } from '~/modules/chat/chat-search/core/transcript/chapterTopics';

export interface Action {
  root: string;
  gerund: string;
  /** Prepositions this action is usually spoken with, as in "going to" and "talking about". */
  prepositions: Set<string>;
  needsPreposition: boolean;
  uses: number;
}

/** What one stream's own captions reveal about its words. */
export interface Vocabulary {
  /** Words spoken all through the stream, so they do not describe a chapter. */
  common: Set<string>;
  /** The most used words, which hold sentences together: "is", "and", "of". */
  connecting: Set<string>;
  spread: SpreadCounter;
  /** Maps every spoken form ("raided", "raiding", "raids") to its action. */
  actions: Map<string, Action>;
}

// Grammar is the only fixed word knowledge. Everything else is learned from the stream.
export const Determiners = new Set('a an the my your his her our their this that these those some another'.split(' '));
export const Particles = new Set('up down out off back over'.split(' '));
export const Negations = new Set('not never no without'.split(' '));
const Prepositions = new Set('to into about with at on in for from through around'.split(' '));
const VerbIntroductions = new Set('to gonna wanna can could will would should lets'.split(' '));
const LightVerbs = new Set('be do have get try say come'.split(' '));

const MaxWindowWords = 400;
const MinWindowWords = 100;
const MinWindows = 40;
const MinClusterDeviation = 2;
const CommonWindowShare = 0.2;
const ConnectingWindowShare = 0.5;
const MinCommonWindows = 3;
const MinVerbUses = 2;
const MinGerundShare = 0.1;
const MinPrepositionShare = 0.12;

/** Tracks how words are spread over a stream, which is what separates topics from everyday talk. */
export class SpreadCounter {
  private readonly windowWords: number;
  private readonly windows: number;
  private readonly uses = new Map<string, { count: number; windows: number; last: number }>();

  constructor(totalWords: number) {
    this.windowWords = Math.min(MaxWindowWords, Math.max(MinWindowWords, totalWords / MinWindows));
    this.windows = Math.max(1, Math.ceil(totalWords / this.windowWords));
  }

  /** Positions must be added in order. */
  add(key: string, position: number): void {
    const window = Math.floor(position / this.windowWords);
    const use = this.uses.get(key);
    if (!use) {
      this.uses.set(key, { count: 1, windows: 1, last: window });
      return;
    }
    use.count += 1;
    if (use.last !== window) use.windows += 1;
    use.last = window;
  }

  findCommon(windowShare = CommonWindowShare): Set<string> {
    const needed = Math.max(MinCommonWindows, this.windows * windowShare);
    return new Set([...this.uses].filter(([, { windows }]) => windows >= needed).map(([key]) => key));
  }

  /** Checks whether a word sits in clearly fewer places than the same number of random uses would. */
  isClustered(key: string): boolean {
    const use = this.uses.get(key);
    if (!use) return false;
    const total = this.windows;
    const missed = (1 - 1 / total) ** use.count;
    const expected = total * (1 - missed);
    const variance = total * missed + total * (total - 1) * (1 - 2 / total) ** use.count - (total * missed) ** 2;
    return expected - use.windows >= MinClusterDeviation * Math.sqrt(Math.max(0.01, variance));
  }
}

export function countSpread(words: string[]): SpreadCounter {
  const spread = new SpreadCounter(words.length);
  for (const [index, word] of words.entries()) spread.add(word, index);
  return spread;
}

/**
 * Finds verbs by their forms: "raiding" is an action when "raid" is also spoken after "to" or "can".
 * Verbs that are rarely spoken with "-ing", such as "know" and "want", do not describe an activity.
 */
function findActions(words: SpokenWord[]): Map<string, Action> {
  const counts = new Map<string, number>();
  const introduced = new Map<string, number>();
  for (const [index, { word }] of words.entries()) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
    if (VerbIntroductions.has(words[index - 1]?.word ?? '')) introduced.set(word, (introduced.get(word) ?? 0) + 1);
  }

  const actions = new Map<string, Action>();
  for (const [gerund, count] of counts) {
    if (count < MinVerbUses || gerund.length < 5 || !gerund.endsWith('ing')) continue;
    const stem = gerund.slice(0, -3);
    const [root] = [stem, `${stem}e`, stem.replace(/(.)\1$/u, '$1')].sort(
      (a, b) => (introduced.get(b) ?? 0) - (introduced.get(a) ?? 0),
    ) as [string];
    if ((introduced.get(root) ?? 0) < MinVerbUses || Determiners.has(root) || LightVerbs.has(root)) continue;
    if (isProfaneToken(gerund) || isProfaneToken(root)) continue;
    if (count / (count + counts.get(root)!) < MinGerundShare) continue;
    const action: Action = { root, gerund, prepositions: new Set(), needsPreposition: false, uses: 0 };
    const base = root.replace(/e$/u, '');
    for (const form of [root, gerund, `${root}s`, `${root}es`, `${base}ed`, `${stem}ed`]) {
      if (counts.has(form)) actions.set(form, action);
    }
  }

  const links = new Map<Action, Map<string, number>>();
  for (const [index, { word }] of words.entries()) {
    const action = actions.get(word);
    if (!action) continue;
    action.uses += 1;
    const next = words[index + 1]?.word ?? '';
    const link = Prepositions.has(next) ? next : Determiners.has(next) ? 'direct' : '';
    if (!link) continue;
    const known = links.get(action) ?? new Map<string, number>();
    links.set(action, known.set(link, (known.get(link) ?? 0) + 1));
  }
  for (const [action, known] of links) {
    let total = 0;
    for (const [link, count] of known) {
      if (link === 'direct') continue;
      total += count;
      if (count >= MinVerbUses && count / action.uses >= MinPrepositionShare) action.prepositions.add(link);
    }
    action.needsPreposition = action.prepositions.size > 0 && total > (known.get('direct') ?? 0) * 3;
  }
  return actions;
}

export function learnVocabulary(words: SpokenWord[]): Vocabulary {
  const spread = countSpread(words.map(({ word }) => word));
  const common = spread.findCommon();
  const connecting = spread.findCommon(ConnectingWindowShare);
  // Contractions such as "I've" and "don't" are grammar, however rarely they are spoken.
  for (const { word, raw } of words) {
    if (!/\p{L}['’]\p{Ll}/u.test(raw)) continue;
    common.add(word);
    connecting.add(word);
  }
  return { common, connecting, spread, actions: findActions(words) };
}
