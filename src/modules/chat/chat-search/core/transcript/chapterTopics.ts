import { Determiners } from '~/modules/chat/chat-search/core/transcript/chapterVocabulary';
import { SpreadCounter } from '~/modules/chat/chat-search/core/transcript/chapterVocabulary';
import type { Vocabulary } from '~/modules/chat/chat-search/core/transcript/chapterVocabulary';
import { isProfaneToken } from '~/modules/chat/chat-search/core/transcript/profanityFilter';
import { normalizeWord } from '~/modules/chat/chat-search/core/transcript/transcriptText';
import type { TranscriptCue, TranscriptLine } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

export interface SpokenWord {
  word: string;
  raw: string;
  isPossessive: boolean;
  time: number;
  line: number;
  /** A sentence starts here, so a capital letter says nothing about the word being a name. */
  startsSentence: boolean;
  isLyrics: boolean;
}

export type TopicKind = 'name' | 'phrase' | 'noun';

export interface Topic {
  id: string;
  kind: TopicKind;
  label: string;
  words: string[];
  /** A name that comes up all over the stream says little about one chapter. */
  isScattered?: boolean;
  /** Used when the captions dropped the article: "making a game", "going to the ATM". */
  article: 'a' | 'the' | '';
}

/** Names known before reading the captions. */
export interface StreamNames {
  channelSlug: string;
  title: string;
}

export interface TopicMention {
  topic: Topic;
  /** Range in the spoken-word list, end exclusive. */
  from: number;
  to: number;
  time: number;
}

interface WordUse {
  count: number;
  /** Uses away from a sentence start, where capital letters are evidence of a name. */
  inner: number;
  capitalized: number;
  possessive: number;
  afterA: number;
  afterThe: number;
  /** Uses directly after a word such as "the", and how many of those end the noun phrase. */
  determined: number;
  determinedHead: number;
  /** Uses that end a noun phrase, as in "the pawn shop is". */
  head: number;
  surfaces: Map<string, number>;
}

const PauseSeconds = 1.6;
const MinNameUses = 2;
const MinPhraseUses = 3;
const MinNounUses = 4;
const FixedPhraseShare = 0.6;
/** Shorter streams reveal too little grammar to trust word pairs without an article. */
const MinFixedPhraseStreamWords = 4_000;
const MinHeadShare = 0.4;
const MaxNameWords = 4;
const NameConnectors = new Set(['of', 'the', 'and']);
const Contraction =
  /^(?:it|that|he|she|what|there|here|let|who|how|where|when|why|everything|everybody|everyone|nobody)$/u;

function addCount<Key>(counts: Map<Key, number>, key: Key): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function mostUsed(counts: Map<string, number>, fallback: string): string {
  let best = fallback;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

/** Removes a possessive ending ("Vinny's") but keeps contractions such as "what's". */
function readSpokenWord(text: string): Pick<SpokenWord, 'word' | 'raw' | 'isPossessive'> {
  const raw = text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const possessive = /^(.{2,})['’]s$/iu.exec(raw);
  const isPossessive = possessive !== null && !Contraction.test(possessive[1]!.toLowerCase());
  const base = isPossessive ? possessive[1]! : raw;
  return { word: normalizeWord(base), raw: base, isPossessive };
}

export function readSpokenWords(cues: TranscriptCue[], lines: TranscriptLine[]): SpokenWord[] {
  const words: SpokenWord[] = [];
  let startsSentence = true;
  let previousEnd = -Infinity;
  for (const line of lines) {
    for (let index = line.firstCue; index <= line.lastCue; index += 1) {
      const cue = cues[index]!;
      if (cue.start - previousEnd > PauseSeconds) startsSentence = true;
      previousEnd = cue.end;
      for (const text of cue.text.split(/\s+/u)) {
        const spoken = readSpokenWord(text);
        if (spoken.word) {
          words.push({ ...spoken, time: cue.start, line: line.id, startsSentence, isLyrics: line.kind === 'lyrics' });
        }
        startsSentence = /[.!?]["”')]?$/u.test(text);
      }
    }
  }
  return words;
}

export function isContentWord(word: string, { common }: Vocabulary): boolean {
  return word.length >= 3 && !/^\d+$/u.test(word) && !common.has(word) && !isProfaneToken(word);
}

function isCapitalized(raw: string): boolean {
  return /^\p{Lu}/u.test(raw);
}

function countWordUses(
  words: SpokenWord[],
  { common, connecting }: Vocabulary,
  inPhrase?: Uint8Array,
): Map<string, WordUse> {
  const uses = new Map<string, WordUse>();
  for (const [index, { word, raw, isPossessive, startsSentence }] of words.entries()) {
    if (inPhrase?.[index]) continue;
    let use = uses.get(word);
    if (!use) {
      use = {
        count: 0,
        inner: 0,
        capitalized: 0,
        possessive: 0,
        afterA: 0,
        afterThe: 0,
        determined: 0,
        determinedHead: 0,
        head: 0,
        surfaces: new Map(),
      };
      uses.set(word, use);
    }
    use.count += 1;
    if (isPossessive) use.possessive += 1;
    if (!startsSentence) {
      use.inner += 1;
      if (isCapitalized(raw)) {
        use.capitalized += 1;
        addCount(use.surfaces, raw);
      }
    }

    const before = words[index - 1]?.word ?? '';
    if (before === 'a' || before === 'an') use.afterA += 1;
    if (before === 'the') use.afterThe += 1;
    const isIntroduced =
      Determiners.has(before) || (Determiners.has(words[index - 2]?.word ?? '') && !common.has(before));
    const next = words[index + 1];
    const endsPhrase = !next || next.startsSentence || connecting.has(next.word);
    if (isIntroduced && endsPhrase) use.head += 1;
    if (!Determiners.has(before)) continue;
    use.determined += 1;
    if (endsPhrase) use.determinedHead += 1;
  }
  return uses;
}

function isName(word: string, use: WordUse, { common }: Vocabulary): boolean {
  if (word.length < 2 || /^\d/u.test(word) || use.capitalized < MinNameUses || isProfaneToken(word)) return false;
  // "I'm" is always capitalized.
  if ([...use.surfaces.keys()].some((surface) => /['’]\p{Ll}/u.test(surface))) return false;
  const share = use.capitalized / Math.max(1, use.inner);
  // Captions miss some capitals. Frequent capitals still mark a name that is also an ordinary word.
  return share >= 0.5 || (!common.has(word) && use.capitalized >= 6 && share >= 0.3);
}

/** Counts how often each phrase is spoken with any capitalization. */
function countSpoken(words: SpokenWord[], phrases: Iterable<string>): Map<string, number> {
  const byFirstWord = new Map<string, string[][]>();
  for (const phrase of phrases) {
    const parts = phrase.split(' ');
    const known = byFirstWord.get(parts[0]!);
    if (known) known.push(parts);
    else byFirstWord.set(parts[0]!, [parts]);
  }
  const counts = new Map<string, number>();
  for (const [index, { word }] of words.entries()) {
    for (const parts of byFirstWord.get(word) ?? []) {
      const spoken = parts.every((part, offset) => {
        const next = words[index + offset];
        return next?.word === part && (offset === 0 || !next.startsSentence);
      });
      if (spoken) addCount(counts, parts.join(' '));
    }
  }
  return counts;
}

/** Collects word runs such as "West Virginia" or "pawn shop" that mostly occur together. */
function findPhrases(words: SpokenWord[], uses: Map<string, WordUse>, vocabulary: Vocabulary): Map<string, Topic> {
  const names = new Map<string, { count: number; surfaces: Map<string, number> }>();
  const pairs = new Map<string, number>();
  const determinedPairs = new Set<string>();
  const pairSpread = new SpreadCounter(words.length);
  const isContent = new Map([...uses.keys()].map((word) => [word, isContentWord(word, vocabulary)]));
  const isNamePart = new Map(
    [...uses].map(([word, use]) => [word, isName(word, use, vocabulary) || !vocabulary.connecting.has(word)]),
  );

  for (let i = 0; i < words.length - 1; i += 1) {
    const first = words[i]!;
    const second = words[i + 1]!;
    if (second.startsSentence) continue;
    if (first.word !== second.word && isContent.get(first.word) && isContent.get(second.word)) {
      const pair = `${first.word} ${second.word}`;
      addCount(pairs, pair);
      if (Determiners.has(words[i - 1]?.word ?? '')) determinedPairs.add(pair);
      pairSpread.add(pair, i);
    }
    if (!isCapitalized(first.raw) || !isNamePart.get(first.word) || /^\d/u.test(first.word)) continue;

    let key = first.word;
    let surface = first.raw;
    for (let length = 2; length <= MaxNameWords; length += 1) {
      const last = words[i + length - 1];
      if (!last || last.startsSentence) break;
      const isCapital = isCapitalized(last.raw);
      if (!isCapital && !NameConnectors.has(last.word)) break;
      key += ` ${last.word}`;
      surface += ` ${last.raw}`;
      if (!isCapital || NameConnectors.has(last.word)) continue;
      let entry = names.get(key);
      if (!entry) {
        entry = { count: 0, surfaces: new Map() };
        names.set(key, entry);
      }
      entry.count += 1;
      addCount(entry.surfaces, surface);
    }
  }

  for (const [key, { count }] of names) if (count < MinNameUses) names.delete(key);
  const spoken = countSpoken(words, names.keys());
  const topics = new Map<string, Topic>();
  for (const [key, entry] of names) {
    const parts = key.split(' ');
    if (new Set(parts).size < parts.length || parts.some(isProfaneToken)) continue;
    const contentParts = parts.filter((part) => isNamePart.get(part));
    // Two everyday words with capitals ("White House") are fine, but every word needs name evidence.
    if (contentParts.length < 2 || contentParts.some((part) => (uses.get(part)?.capitalized ?? 0) < MinNameUses))
      continue;
    const rarest = Math.min(...contentParts.map((part) => uses.get(part)!.count));
    const together = spoken.get(key) ?? entry.count;
    if (together / rarest < 0.25) continue;
    topics.set(key, {
      id: key,
      kind: 'name',
      label: mostUsed(entry.surfaces, key),
      words: parts,
      article: '',
    });
  }

  for (const [key, count] of pairs) {
    if (count < MinPhraseUses || topics.has(key) || !pairSpread.isClustered(key)) continue;
    const parts = key.split(' ');
    const [first, last] = [uses.get(parts[0]!)!, uses.get(parts[1]!)!];
    if (count / Math.min(first.count, last.count) < 0.25 || vocabulary.actions.has(parts[1]!)) continue;
    // "Never seen" is not a thing. "Oxy cotton" is one, because its words are rarely spoken apart.
    const isFixed =
      words.length >= MinFixedPhraseStreamWords && count / Math.min(first.count, last.count) >= FixedPhraseShare;
    if (!isFixed && (!determinedPairs.has(key) || last.head < 2)) continue;
    // "Quit streaming" and "photo realistic" are not things.
    if (/(?:ing|ic|ly)$/u.test(parts[1]!)) continue;
    const action = vocabulary.actions.get(parts[0]!);
    // "buying cheese" is an action with an object, while "crafting bench" acts as one noun.
    if (action && first.head === 0) continue;
    const label = parts.map((part) =>
      isName(part, uses.get(part)!, vocabulary) ? mostUsed(uses.get(part)!.surfaces, part) : part,
    );
    topics.set(key, { id: key, kind: 'phrase', label: label.join(' '), words: parts, article: 'the' });
  }
  return topics;
}

/** Folds spellings the captions mix up ("Vinnie", "Vinny") into one key without merging different names. */
function spellingKey(word: string): string {
  return word
    .replace(/(?:ie|ey|ee|y)$/u, 'i')
    .replace(/ph/gu, 'f')
    .replace(/ck|c(?![ehiy])/gu, 'k')
    .replace(/(.)\1+/gu, '$1');
}

function singularOf(word: string): string {
  if (word.length < 4 || !word.endsWith('s') || /(?:ss|us|is)$/u.test(word)) return word;
  return word.endsWith('ies') && word.length > 4 ? `${word.slice(0, -3)}y` : word.slice(0, -1);
}

function consonantsOf(word: string): string {
  return spellingKey(word).replace(/(?!^)[aeiouy]/gu, '');
}

/** The streamer is mentioned throughout their own VOD, so their name does not describe a chapter. */
function isHostName(word: string, channelSlug: string): boolean {
  if (word.length < 3 || channelSlug.length < 3) return false;
  if (channelSlug.includes(word) || word.includes(channelSlug)) return true;
  return word.length >= 4 && consonantsOf(word) === consonantsOf(channelSlug) && spellingKey(channelSlug).endsWith('i');
}

/** Reads names from the VOD title, where the streamer spelled them correctly. */
function readTitleNames(title: string, vocabulary: Vocabulary): Map<string, string> {
  const names = new Map<string, string>();
  for (const [raw] of title.matchAll(/\p{Lu}[\p{L}\p{N}]{3,}/gu)) {
    const word = normalizeWord(raw);
    if (raw !== raw.toUpperCase() && isContentWord(word, vocabulary)) names.set(spellingKey(word), raw);
  }
  return names;
}

function findAcronym(use: WordUse): string | undefined {
  return [...use.surfaces].find(([surface, count]) => count >= 2 && /^\p{Lu}{2,5}$/u.test(surface))?.[0];
}

function labelName(word: string, use: WordUse, titleNames: Map<string, string>): string {
  const label = titleNames.get(spellingKey(word)) ?? findAcronym(use) ?? mostUsed(use.surfaces, word);
  // "McDonald's" is spoken with its ending almost every time, unlike "Vinny's".
  return use.count >= 3 && use.possessive / use.count >= 0.6 ? `${label}'s` : label;
}

/** Finds the one full name a short name belongs to, as "Jalen" belongs to "Jalen Brown". */
function findFullNames(phrases: Map<string, Topic>, phraseUses: Map<Topic, number>): Map<string, Topic | null> {
  const fullNames = new Map<string, Topic | null>();
  for (const topic of phrases.values()) {
    if (topic.kind !== 'name' || !phraseUses.has(topic)) continue;
    for (const word of topic.words.map(singularOf)) {
      // A word shared by several names, such as "White", does not identify one of them.
      if (!NameConnectors.has(word)) fullNames.set(word, fullNames.has(word) ? null : topic);
    }
  }
  return fullNames;
}

function findArticle({ count, afterA, afterThe }: WordUse): Topic['article'] {
  if (afterA >= 2) return 'a';
  return afterThe / count >= 0.25 ? 'the' : '';
}

function findSingleTopics(
  uses: Map<string, WordUse>,
  titleNames: Map<string, string>,
  phrases: Map<string, Topic>,
  phraseUses: Map<Topic, number>,
  vocabulary: Vocabulary,
): Map<string, Topic> {
  const topics = new Map<string, Topic>();
  const fullNames = findFullNames(phrases, phraseUses);
  const nameBySpelling = new Map<string, Topic>();

  const names = [...uses]
    .filter(
      ([word, use]) => isName(word, use, vocabulary) || (use.count >= MinNameUses && titleNames.has(spellingKey(word))),
    )
    .sort((a, b) => b[1].capitalized - a[1].capitalized);
  for (const [word, use] of names) {
    const key = spellingKey(word);
    const known = nameBySpelling.get(key) ?? nameBySpelling.get(spellingKey(singularOf(word)));
    if (known && word.length >= 4) {
      topics.set(word, known);
      continue;
    }
    const fullName = fullNames.get(singularOf(word));
    if (fullName && phraseUses.get(fullName)! >= use.count * 0.3) {
      topics.set(word, fullName);
      continue;
    }
    const label = labelName(word, use, titleNames);
    const article = use.afterThe / use.count >= 0.4 ? 'the' : '';
    const isScattered = !vocabulary.spread.isClustered(word);
    const topic: Topic = { id: word, kind: 'name', label, words: [word], isScattered, article };
    topics.set(word, topic);
    nameBySpelling.set(key, topic);
  }

  for (const [word, use] of uses) {
    const base = singularOf(word);
    if (topics.has(word) || !isContentWord(word, vocabulary) || !isContentWord(base, vocabulary)) continue;
    const singular = uses.get(base);
    const plural = base === word ? uses.get(`${word}s`) : use;
    const count = (singular?.count ?? 0) + (plural?.count ?? 0);
    const head = (singular?.head ?? 0) + (plural?.head ?? 0);
    if (count < MinNounUses || head < 2 || head / count < 0.18) continue;
    // "The car itself" and "the same thing" do not make "itself" or "same" a thing.
    const determined = (singular?.determined ?? 0) + (plural?.determined ?? 0);
    const determinedHead = (singular?.determinedHead ?? 0) + (plural?.determinedHead ?? 0);
    if (determined < 2 || determinedHead / determined < MinHeadShare) continue;
    if (!vocabulary.spread.isClustered(base) && !vocabulary.spread.isClustered(`${base}s`)) continue;
    // "The drive" is a noun, but most uses of action words are verbs.
    if (vocabulary.actions.has(base) && head / count < 0.4) continue;
    const known = topics.get(base) ?? topics.get(`${base}s`);
    if (known?.kind === 'name') continue;
    const usual = (plural?.count ?? 0) > (singular?.count ?? 0) ? `${base}s` : base;
    const spoken = uses.has(usual) ? usual : word;
    const label = findAcronym(uses.get(spoken)!) ?? spoken;
    const article = usual === base && singular ? findArticle(singular) : '';
    topics.set(word, known ?? { id: base, kind: 'noun', label, words: [base], article });
  }
  return topics;
}

/** Finds the known phrase that starts at a word, longest first. */
function matchPhrase(
  words: SpokenWord[],
  from: number,
  phrases: Map<string, Topic>,
): { topic: Topic; to: number } | null {
  let length = 1;
  while (length < MaxNameWords && from + length < words.length && !words[from + length]!.startsSentence) length += 1;
  for (let size = length; size >= 2; size -= 1) {
    let key = words[from]!.word;
    for (let i = 1; i < size; i += 1) key += ` ${words[from + i]!.word}`;
    const topic = phrases.get(key);
    if (topic) return { topic, to: from + size };
  }
  return null;
}

/** Finds every person, place, game, and thing that is mentioned often enough to describe a chapter. */
export function findTopicMentions(words: SpokenWord[], vocabulary: Vocabulary, names: StreamNames): TopicMention[] {
  const phrases = findPhrases(words, countWordUses(words, vocabulary), vocabulary);
  const inPhrase = new Uint8Array(words.length);
  const phraseUses = new Map<Topic, number>();
  const mentions: TopicMention[] = [];
  const phraseStarts = new Set([...phrases.values()].map(({ words: [first] }) => first));
  for (let i = 0; i < words.length; i += 1) {
    const match = phraseStarts.has(words[i]!.word) ? matchPhrase(words, i, phrases) : null;
    if (!match) continue;
    inPhrase.fill(1, i, match.to);
    addCount(phraseUses, match.topic);
    if (!words[i]!.isLyrics) mentions.push({ topic: match.topic, from: i, to: match.to, time: words[i]!.time });
    i = match.to - 1;
  }

  // "House" in "Waffle House" must not turn every other house into a name.
  const singles = findSingleTopics(
    countWordUses(words, vocabulary, inPhrase),
    readTitleNames(names.title, vocabulary),
    phrases,
    phraseUses,
    vocabulary,
  );
  for (const [index, { word, time, isLyrics }] of words.entries()) {
    const topic = inPhrase[index] || isLyrics ? undefined : singles.get(word);
    if (topic) mentions.push({ topic, from: index, to: index + 1, time });
  }
  const channelSlug = names.channelSlug.toLowerCase().replace(/[^a-z\d]/gu, '');
  return mentions
    .filter(({ topic }) => topic.kind !== 'name' || !topic.words.some((word) => isHostName(word, channelSlug)))
    .sort((a, b) => a.from - b.from);
}
