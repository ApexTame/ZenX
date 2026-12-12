import {
  capitalizeFirstLetter,
  foldInflection,
  isGrammarWord,
  isLexicalToken,
  normalizeWord,
} from '~/modules/chat/chat-search/core/transcript/transcriptText';

interface ChapterRule {
  pattern: RegExp;
  prefix: string;
  weight: number;
  canAnchor?: boolean;
  question?: boolean;
  baseAction?: boolean;
  gerundAction?: boolean;
  topicBeforeAction?: boolean;
  confirmedByReply?: boolean;
}

export interface ChapterPhrase {
  title: string;
  topic: string[];
  offset: number;
  weight: number;
  canAnchor: boolean;
  needsReply: boolean;
}

export interface ActionVerbMention {
  root: string;
  gerund: string;
  spatial: boolean;
  offset: number;
}

export interface ObjectPhraseMention {
  phrase: string;
  roots: string[];
  locative: boolean;
  contrasted: boolean;
}

const PersonalSubject = String.raw`(?:i|we|you|they|he|she)`;
const Progressive = String.raw`(?:i(?:['’]?m| am)|(?:we|they|you)(?:['’]?re| are)|(?:he|she)(?:['’]?s| is))`;

const BaseActions = new Set(
  [
    'add apply ask bake bid bring build buy call catch change check choose clean climb close collect compare',
    'cook craft customize debate discuss drive drop edit equip escape explore feed fight find finish fish fix',
    'follow gamble get grind heal hide hunt inspect install invest join learn load look loot make meet move',
    'negotiate open order organize paint park pay pick plant play practice prepare race raid react record',
    'register remove repair replace reset review ride rob run save search sell send set shop sign solve start',
    'stop swap switch take teach test trade tune try unlock upgrade visit wait wash watch work write',
  ]
    .join(' ')
    .split(' '),
);

// Concrete verbs suitable for cross-cue verb+object synthesis (excludes light/vague verbs like get, make, look, try).
const CrossCueActions = new Set(
  [
    'bake bid build buy change check choose clean climb close collect compare cook craft customize debate',
    'discuss drive drop edit equip escape explore fight find fish fix gamble grind heal hide hunt inspect',
    'install invest join loot negotiate open order organize paint park pay pick plant practice prepare race',
    'raid register repair replace reset review ride rob save search sell send shop solve swap switch teach',
    'test trade tune unlock upgrade wash watch write',
  ]
    .join(' ')
    .split(' '),
);

const SpatialActionRoots = new Set(['climb', 'drive', 'escape', 'hide', 'park', 'race', 'ride']);

// Short consonant-vowel-consonant verbs that double the final consonant before -ing.
const DoubleConsonantRoots = new Set([
  'bid',
  'chop',
  'cut',
  'dig',
  'drop',
  'get',
  'grab',
  'hit',
  'plan',
  'put',
  'rob',
  'run',
  'set',
  'shop',
  'sit',
  'stop',
  'swap',
  'win',
]);

// Common nouns/adjectives ending in -ing that are not action verbs.
const NonVerbIng = new Set([
  'anything',
  'building',
  'ceiling',
  'clothing',
  'evening',
  'everything',
  'feeling',
  'lightning',
  'meaning',
  'morning',
  'nothing',
  'ring',
  'sibling',
  'something',
  'spring',
  'string',
  'thing',
  'warning',
  'wedding',
  'wing',
]);

// High-frequency conversational verbs, pronouns, numbers, and adjectives that cannot serve as cross-cue noun objects.
const NonObjectWords = new Set(
  [
    'able actually ago alive almost already always anymore anyone anything anyway around away back bad',
    'basically beat become believe best better big bit bring broke call came care catch cause change check',
    'close come cool could couple crazy cut damn dead definitely die different doing done dont down dude',
    'early easy eight eighteen eighty eleven else end enough even ever every everybody everyone everything',
    'exact fair fall far fast feel few fifteen fifty find fine finish first five fix follow forget forty',
    'found four fourteen free full funny gave get getting give glad goes going gone good got gotta grab',
    'great guess guy guys had happen happy hard hate have having head hear hell help here hey high hit',
    'hold honest honestly hope hour huge hundred hurt idea imagine important instead into isnt keep kill',
    'kind kinda knew know known last late least leave left let letting like listen little live long look',
    'looking lose lost lot loud love low made make making man many matter may maybe mean meant meet might',
    'million mind minute miss moment month more most move much must nah near need never new next nice nine',
    'nineteen ninety nobody none nope normal nothing notice okay old once one only open original other',
    'outside own paid part pass pay people perfect person pick place plan play please plenty point pretty',
    'probably pull push put quick quite rather ready real really reason remember right said same saw say',
    'saying second see seeing seem seen send seven seventeen seventy shit shoot short should show shut',
    'sick side since sit six sixteen sixty sleep slow small smart some somebody someone something sometimes',
    'soon sorry sort sorta sound sounds spend stand start stay still stop stuff stupid supposed sure',
    'switch take taking talk talking tell ten thank thanks thats their them then there these they thing',
    'things think thinking third thirteen thirty this those though thought thousand three threw through',
    'throw time tired today together told tomorrow tonight too took top totally touch true try trying turn',
    'twelve twenty two understand unless until used using usually very wait waiting wake walk wanna want',
    'wanted watch way wear week weird well went were whatever whats where whether which while whole',
    'whose why wide will win wish with without woke woman wont word work working worse worst worth would',
    'wrong yeah year years yep yes yesterday yet yall young your youre zero',
  ]
    .join(' ')
    .split(' '),
);

// Irregular or e-dropping verb stems folded by foldInflection back to their base lemma.
const ActionLemmaMap = new Map<string, string>([
  ['bought', 'buy'],
  ['built', 'build'],
  ['caught', 'catch'],
  ['chang', 'change'],
  ['choos', 'choose'],
  ['clos', 'close'],
  ['customiz', 'customize'],
  ['debat', 'debate'],
  ['driv', 'drive'],
  ['drove', 'drive'],
  ['escap', 'escape'],
  ['found', 'find'],
  ['gambl', 'gamble'],
  ['hid', 'hide'],
  ['mak', 'make'],
  ['mov', 'move'],
  ['negotiat', 'negotiate'],
  ['organiz', 'organize'],
  ['paid', 'pay'],
  ['practic', 'practice'],
  ['prepar', 'prepare'],
  ['rac', 'race'],
  ['remov', 'remove'],
  ['replac', 'replace'],
  ['rid', 'ride'],
  ['sav', 'save'],
  ['sold', 'sell'],
  ['solv', 'solve'],
  ['tak', 'take'],
  ['trad', 'trade'],
  ['tun', 'tune'],
  ['upgrad', 'upgrade'],
  ['won', 'win'],
  ['writ', 'write'],
]);

const ChapterRules: readonly ChapterRule[] = [
  {
    pattern: new RegExp(
      String.raw`\b(?:${Progressive} (?:talking about|discussing|debating|interested in|obsessed with)|${PersonalSubject} (?:talked|chatted|discussed) about) `,
      'iu',
    ),
    prefix: '',
    weight: 2,
  },
  {
    pattern: /\b(?:i(?:['’]?m| am)|we(?:['’]?re| are)) getting (?<topic>[a-z]{3,}(?:ed|en))\b(?: or maybe not\b)?/iu,
    prefix: 'Getting ',
    weight: 4,
    canAnchor: true,
    confirmedByReply: true,
  },
  {
    pattern: new RegExp(String.raw`\b${Progressive} (?:just )?(?<action>[a-z]{3,}ing) `, 'iu'),
    prefix: '',
    weight: 4,
    canAnchor: true,
  },
  {
    pattern: new RegExp(
      String.raw`\b${PersonalSubject} (?:just )?(?<action>bought|built|caught|closed|drove|earned|finished|found|fixed|installed|lost|opened|paid|repaired|replaced|sold|started|tested|unlocked|won) `,
      'iu',
    ),
    prefix: '',
    weight: 4,
    canAnchor: true,
  },
  {
    pattern: new RegExp(
      String.raw`\b(?:what if ${PersonalSubject}|should ${PersonalSubject}) (?<action>[a-z]+) `,
      'iu',
    ),
    prefix: 'Considering ',
    weight: 3,
    question: true,
    baseAction: true,
    gerundAction: true,
    canAnchor: true,
  },
  {
    pattern: new RegExp(
      String.raw`\b${PersonalSubject} (?:want|plan|hope|need|have|intend) to (?<action>[a-z]+) `,
      'iu',
    ),
    prefix: 'Plans to ',
    weight: 3,
    baseAction: true,
    canAnchor: true,
  },
  {
    pattern: /\blet(?:['’]?s| us) (?:go )?(?<action>[a-z]+) /iu,
    prefix: 'Plans to ',
    weight: 3,
    baseAction: true,
  },
  {
    pattern: /\blet me (?:check|inspect|look at) /iu,
    prefix: 'Checking ',
    weight: 4,
  },
  {
    pattern: new RegExp(
      String.raw`\bhow (?:do|does|did|can|could|should|would) ${PersonalSubject} (?<action>[a-z]+) `,
      'iu',
    ),
    prefix: 'Asking how to ',
    weight: 3,
    question: true,
    baseAction: true,
  },
  {
    pattern: /\b(?:do you have|can i (?:get|have)|where is) /iu,
    prefix: 'Asking about ',
    weight: 3,
    question: true,
    canAnchor: true,
  },
  {
    pattern: /\bthere (?:was|is) (?<topic>an? [\p{L}\p{M}]+(?: [\p{L}\p{M}]+)?) (?<action>[a-z]{3,}ing)\b/iu,
    prefix: 'Spotting ',
    weight: 4,
    topicBeforeAction: true,
    canAnchor: true,
  },
];

// Scan the caption once. Each outer capture identifies the rule that supplied the match.
const ChapterPattern = new RegExp(
  ChapterRules.map(({ pattern }) => `(${pattern.source.replace(/\(\?<\w+>/gu, '(?:')})`).join('|'),
  'giu',
);

const Filler =
  /^(?:actually|already|anymore|anyway|basically|bit|blah|bro|chat|dude|gonna|gotta|guys|honestly|huh|kinda|like|man|maybe|oh|okay|really|right|something|sorta|stuff|thing|though|today|tomorrow|uh|um|wait|wanna|whatever|yall|yeah|yet|yo)$/iu;
const ClauseBreak =
  /^(?:and|are|as|because|but|can|cause|could|did|do|does|had|has|have|he|how|i|if|is|it|me|need|no|not|or|she|should|so|than|then|they|unless|was|we|were|what|when|where|which|who|why|will|would|you)(?:['’].*)?$/iu;
const Determiner = /^(?:a|an|another|the|this|that|these|those|my|our|your|his|her|their|some)$/iu;
const Preposition = /^(?:at|for|from|in|into|of|on|to|with)$/iu;
const LocativePreposition = /^(?:at|behind|by|from|in|into|near|off|on|onto|over|under)$/iu;
const NonAction =
  /^(?:being|believe|coming|doing|going|having|joking|knowing|liking|meaning|pretending|refusing|saying|seeing|talking|thinking|trying|wanting)$/iu;
const WeakTopic =
  /^(?:anything|bad|better|big|crazy|default|different|done|easy|everything|fast|fifty|first|forty|free|good|great|hard|here|high|hundred|kind|last|left|little|long|lot|low|million|minute|more|much|new|next|nice|ninety|nothing|old|one|original|other|part|place|ready|real|right|same|second|seventy|short|sixty|slow|small|something|stuff|there|thing|third|thirty|thousand|time|true|twenty|way|weird|wrong)$/u;
const Uncertain =
  /\b(?:apparently|claim(?:ed|s)?|didn['’]?t|don['’]?t|if|imagine|never|not|pretend|said|sounds like|suppos(?:e|edly)|thought|unless|wish|would|rumou?r)\b/iu;
const Correction =
  /^\s*[,;]?\s*(?:(?:but|actually)\s+)?(?:just kidding|(?:that|it) never happened|i didn['’]?t|or maybe not)\b/iu;
const VerbAuxLead =
  /^(?:am|are|can|could|did|do|does|gonna|gotta|had|has|have|i|is|it|its|let|lets|might|must|need|should|they|to|want|was|we|were|will|would|you)$/iu;
const ContrastCue = /\b(?:other|secondary|different|versus|instead|between|original|default)\b/iu;

const StatementVerb = /^(?:is|are|was|were|has|have|had|got|met|says?|needs?|wins?|won|loses?|lost)$/u;
const Speculation = /\b(?:maybe|might|could|possibly|probably|perhaps|allegedly)\b/iu;

export function isSpecificChapterAction(title: string): boolean {
  if (ChapterRules.some(({ prefix }) => prefix && title.startsWith(prefix))) return true;
  const [verb, object] = title.split(' ', 2);
  if (!verb || !object) return false;
  if (verb.endsWith('ing')) return true;
  if (!Determiner.test(object) && isGrammarWord(normalizeWord(object))) return false;
  return StatementVerb.test(verb.toLowerCase()) || resolveActionRoot(verb) !== null;
}

export function isChapterStatement(text: string, words: string[], next: string): boolean {
  if (words.length < 3 || Uncertain.test(text) || Speculation.test(text) || Correction.test(next)) return false;
  const first = words[0]!;
  const last = words[words.length - 1]!;
  const hasArticle = first === 'the' || first === 'a' || first === 'an';
  if ((!hasArticle && isGrammarWord(first)) || Filler.test(first) || Filler.test(last)) return false;
  if (Determiner.test(last) || Preposition.test(last) || ClauseBreak.test(last)) return false;

  for (let i = hasArticle ? 2 : 1; i < words.length - 1; i += 1) {
    const word = words[i]!;
    if (StatementVerb.test(word) || (!word.endsWith('ing') && resolveActionRoot(word))) return true;
  }
  return false;
}

export function toGerund(root: string): string {
  const lower = root.toLowerCase();
  if (lower.endsWith('ing')) return lower;
  if (lower.endsWith('ie') && lower.length > 3) return `${lower.slice(0, -2)}ying`;
  if (DoubleConsonantRoots.has(lower)) return `${lower}${lower[lower.length - 1]!}ing`;
  if (lower.endsWith('e') && !lower.endsWith('ee') && lower.length > 2) return `${lower.slice(0, -1)}ing`;
  return `${lower}ing`;
}

export function resolveActionRoot(word: string): string | null {
  const lower = normalizeWord(word);
  if (!lower || lower.length < 3 || NonAction.test(lower) || NonVerbIng.has(lower)) return null;
  if (BaseActions.has(lower)) return lower;
  const mapped = ActionLemmaMap.get(lower);
  if (mapped && BaseActions.has(mapped)) return mapped;
  const folded = foldInflection(lower);
  if (BaseActions.has(folded)) return folded;
  const mappedFolded = ActionLemmaMap.get(folded);
  if (mappedFolded && BaseActions.has(mappedFolded)) return mappedFolded;
  if (lower.endsWith('ed') && BaseActions.has(lower.slice(0, -1))) return lower.slice(0, -1);
  if (lower.endsWith('ed') && BaseActions.has(lower.slice(0, -2))) return lower.slice(0, -2);
  if (lower.endsWith('s') && !lower.endsWith('ss') && BaseActions.has(lower.slice(0, -1))) return lower.slice(0, -1);
  if (lower.endsWith('ing') && lower.length >= 6) {
    const stem = lower.slice(0, -3);
    if (BaseActions.has(stem)) return stem;
    if (BaseActions.has(`${stem}e`)) return `${stem}e`;
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && BaseActions.has(stem.slice(0, -1))) {
      return stem.slice(0, -1);
    }
  }
  return null;
}

const PastOrRefusalTo = /\b(?:failed|forgot|hated|planned|refused|tried|used|wanted)\s+to\s*$/iu;

export function extractActionVerbs(text: string): ActionVerbMention[] {
  const mentions: ActionVerbMention[] = [];
  for (const clauseMatch of text.matchAll(/[^.!?;,]+/gu)) {
    const clause = clauseMatch[0];
    const baseOffset = clauseMatch.index;
    let prevWord = '';
    for (const match of clause.matchAll(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu)) {
      const norm = normalizeWord(match[0]);
      const root = resolveActionRoot(norm);
      if (root && CrossCueActions.has(root)) {
        const isIng = norm.endsWith('ing') && norm.length >= 6;
        const hasVerbContext = isIng || VerbAuxLead.test(prevWord);
        if (hasVerbContext) {
          const lead = clause.slice(0, match.index);
          if (!Uncertain.test(lead) && !PastOrRefusalTo.test(lead)) {
            mentions.push({
              root,
              gerund: toGerund(root),
              spatial: SpatialActionRoots.has(root),
              offset: baseOffset + match.index,
            });
          }
        }
      }
      prevWord = norm;
    }
  }
  return mentions;
}

// Words valid as modifiers in 2-word phrases ("blue car", "primary color") but not standalone 1-word objects.
const ModifierOnlyWords = new Set([
  'black',
  'blue',
  'brown',
  'dark',
  'extra',
  'gray',
  'green',
  'grey',
  'light',
  'orange',
  'pink',
  'primary',
  'purple',
  'red',
  'secondary',
  'white',
  'yellow',
]);

const AdverbLikeSuffix = /(?:fully|ally|ely|ily|sly|tly|dly|rly|nly|wise)$/iu;

function isObjectCandidateToken(raw: string, norm: string, allowModifier = false): boolean {
  if (/['’](?:s|d|ll|m|re|ve|t)$/iu.test(raw)) return false;
  if (!isLexicalToken(norm) || norm.length < 3 || AdverbLikeSuffix.test(norm)) return false;
  if (
    NonObjectWords.has(norm) ||
    (!allowModifier && ModifierOnlyWords.has(norm)) ||
    Filler.test(norm) ||
    ClauseBreak.test(norm) ||
    Determiner.test(norm) ||
    Preposition.test(norm) ||
    NonAction.test(norm)
  ) {
    return false;
  }
  const root = foldInflection(norm);
  if (NonObjectWords.has(root) || WeakTopic.test(norm) || WeakTopic.test(root)) return false;
  if (resolveActionRoot(norm) !== null) return false;
  return true;
}

export function extractWindowObjects(text: string): ObjectPhraseMention[] {
  const results: ObjectPhraseMention[] = [];
  for (const clause of text.split(/[.!?,;]+/u)) {
    const contrasted = ContrastCue.test(clause);
    const words = [...clause.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu)].map((m) => ({
      raw: m[0],
      norm: normalizeWord(m[0]),
    }));

    for (let i = 0; i < words.length; i += 1) {
      const first = words[i]!;
      const validHead = isObjectCandidateToken(first.raw, first.norm, false);
      const validMod = validHead || isObjectCandidateToken(first.raw, first.norm, true);
      if (!validMod) continue;

      // Check whether the noun phrase is introduced by a spatial preposition (e.g. "on the roof").
      const prev1 = i > 0 ? words[i - 1]!.norm : '';
      const prev2 = i > 1 ? words[i - 2]!.norm : '';
      const locative = LocativePreposition.test(prev1) || (Determiner.test(prev1) && LocativePreposition.test(prev2));

      const firstRoot = foldInflection(first.norm);
      const firstCased = i > 0 && /\p{Lu}/u.test(first.raw) ? first.raw : first.raw.toLowerCase();
      if (validHead) {
        results.push({
          phrase: firstCased,
          roots: [firstRoot],
          locative,
          contrasted,
        });
      }

      // Capture 2-word concrete noun phrases (e.g. "primary color", "blue car", "repair kit").
      if (i + 1 < words.length) {
        const second = words[i + 1]!;
        if (isObjectCandidateToken(second.raw, second.norm, false)) {
          const secondRoot = foldInflection(second.norm);
          const secondCased = /\p{Lu}/u.test(second.raw) ? second.raw : second.raw.toLowerCase();
          if (secondRoot !== firstRoot) {
            results.push({
              phrase: `${firstCased} ${secondCased}`,
              roots: [firstRoot, secondRoot],
              locative,
              contrasted,
            });
          }
        }
      }
    }
  }
  return results;
}

function readTopic(text: string): { phrase: string; tokens: string[] } | undefined {
  const words: string[] = [];
  const tokens: string[] = [];
  let end = 0;
  for (const match of text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu)) {
    const word = match[0];
    if (/\S/u.test(text.slice(end, match.index)) || Filler.test(word) || ClauseBreak.test(word)) break;
    const isDeterminer = Determiner.test(word);
    if (isDeterminer && words.length && !Preposition.test(words.at(-1)!)) break;
    const normalized = normalizeWord(word);
    if (tokens.includes(normalized)) break;
    if (!isDeterminer && !Preposition.test(word) && isLexicalToken(normalized)) tokens.push(normalized);
    words.push(word);
    end = match.index + word.length;
    if (words.length === 6) break;
  }

  while (words.length && (Determiner.test(words.at(-1)!) || Preposition.test(words.at(-1)!))) words.pop();

  // Reject dangling infinitive fragments like "to know" or "to buy" with no object after the verb.
  if (
    words.length >= 2 &&
    words[words.length - 2]!.toLowerCase() === 'to' &&
    (BaseActions.has(normalizeWord(words.at(-1)!)) || NonAction.test(normalizeWord(words.at(-1)!)))
  ) {
    return;
  }

  // Trim weak trailing adverbs/pronouns like "there" or "here".
  while (words.length > 1 && /^(?:here|there|this|that)$/iu.test(words.at(-1)!)) words.pop();
  while (words.length && (Determiner.test(words.at(-1)!) || Preposition.test(words.at(-1)!))) words.pop();

  const finalTokens = words
    .map(normalizeWord)
    .filter((token) => !Determiner.test(token) && !Preposition.test(token) && isLexicalToken(token));
  if (!finalTokens.length) return;
  if (finalTokens.length === 1 && WeakTopic.test(finalTokens[0]!)) return;
  return { phrase: words.join(' '), tokens: finalTokens };
}

function isUsableAction(
  rule: ChapterRule,
  action: string | undefined,
  objectStart: string,
  hasObjectLead: boolean,
): boolean {
  if (!action) return !rule.baseAction;
  if (NonAction.test(action) || NonVerbIng.has(action)) return false;

  const actionRoot = resolveActionRoot(action);
  if (rule.baseAction && !actionRoot && (!hasObjectLead || !isLexicalToken(action) || Filler.test(action))) {
    return false;
  }

  // Progressive actions with a known verb stem (e.g. "switching sides", "changing colors") can take
  // bare noun objects; unfamiliar -ing words still require grammatical lead evidence.
  if (action.endsWith('ing') && !rule.topicBeforeAction && !hasObjectLead) {
    const startNorm = normalizeWord(objectStart);
    if (!actionRoot || !isLexicalToken(startNorm) || Filler.test(startNorm) || ClauseBreak.test(startNorm)) {
      return false;
    }
  }

  if ((action === 'start' || action === 'try' || action === 'get') && /^to$/iu.test(objectStart)) return false;
  return true;
}

export function findChapterPhrases(text: string): ChapterPhrase[] {
  const phrases: ChapterPhrase[] = [];
  for (const match of text.matchAll(ChapterPattern)) {
    const rule = ChapterRules.find((_, index) => match[index + 1] !== undefined)!;
    const groups = rule.pattern.exec(match[0])?.groups;
    const rawAction = groups?.action?.toLowerCase();
    const rest = text.slice(match.index + match[0].length);
    const objectStart = rest.split(/\s/u, 1)[0] ?? '';
    const hasObjectLead = Determiner.test(objectStart) || Preposition.test(objectStart) || /^\p{Lu}/u.test(rest);
    if (!isUsableAction(rule, rawAction, objectStart, hasObjectLead)) continue;

    const lead =
      text
        .slice(0, match.index)
        .split(/[.!?;]|\b(?:anyways?|oh|okay)\b/iu)
        .pop() ?? '';
    const clause = rest.split(/[.!?;]/u, 1)[0] ?? '';
    const comma = clause.indexOf(',');
    if (Uncertain.test(lead) || Correction.test(rest.slice(comma < 0 ? clause.length : comma))) continue;
    if (!rule.question && (/^[^.!?;]*\?/u.test(rest) || /\b(?:if|unless|or maybe not)\b/iu.test(clause))) continue;

    const topic = readTopic(groups?.topic ?? clause);
    if (!topic) continue;

    const action = rawAction && rule.gerundAction ? toGerund(resolveActionRoot(rawAction) ?? rawAction) : rawAction;
    let label = topic.phrase;
    if (action) label = rule.topicBeforeAction ? `${label} ${action}` : `${action} ${label}`;
    else if (!rule.prefix) label = label.replace(/^the /iu, '');
    const title = capitalizeFirstLetter(rule.prefix + label);
    if (title.length > 68) continue;

    phrases.push({
      title,
      topic: topic.tokens,
      offset: match.index,
      weight: rule.weight,
      canAnchor: rule.canAnchor ?? false,
      needsReply: rule.confirmedByReply ?? false,
    });
  }
  return phrases;
}
