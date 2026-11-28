import type { TranscriptLine, TranscriptSectionKind } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { normalizeTranscriptText, tokenizeNormalized } from '~/modules/chat/chat-search/core/transcript/vttParser';

function wordSet(words: string): ReadonlySet<string> {
  return new Set(words.trim().split(/\s+/u));
}

function pairRecord(pairs: string): Readonly<Record<string, string>> {
  const record: Record<string, string> = {};
  for (const entry of pairs.trim().split(/\s+/u)) {
    const [key, value] = entry.split(':');
    if (key && value) record[key] = value;
  }
  return record;
}

function properCaseRecord(terms: string): Readonly<Record<string, string>> {
  const record: Record<string, string> = {};
  for (const term of terms.trim().split(/\s+/u)) record[term.toLowerCase()] = term;
  return record;
}

export const StopWords = wordSet(`
  a about above across after again against all almost alone along already also although always am among an and another
  any anybody anyhow anyone anything anyway anyways anywhere are arent around as at away back be because been before
  behind being below beside between beyond both but by can cannot cant could couldnt did didnt do does doesnt doing
  done dont down during each either else enough even ever every everybody everyone everything everywhere except few
  for from further had hadnt has hasnt have havent having he hed hell her here heres hers herself hes him himself his
  how hows i id if ill im in inside into is isnt it its itself ive just let lets may maybe me might more most much
  must my myself near neither never no nobody none nor not nothing now nowhere of off often on once only onto or other
  others our ours ourselves out outside over own per perhaps quite rather same several shall she shed shell shes
  should shouldnt since so some somebody somehow someone something sometimes somewhere still such than that thats the
  their theirs them themselves then there theres these they theyd theyll theyve theyre this those though through
  throughout till to too toward towards under unless until up upon us usually very via was wasnt we wed well were
  werent weve what whatever whats when whenever where wherever whether which while who whoever whom whos whose why
  will with within without wont would wouldnt yet you youd youll your youre yours yourself yourselves youve

  able absolutely accommodate acts actual actually ago agree ah ahh aint alive alright apparently ask asked asking
  attention awkward bad based basically believe belong best better big bigger biggest bit blame boring bought bring
  bringing bro brother brought bruh buddy bunch busy bye call called calling came care cared cares caring case cause
  certain chance change changed changing check checked checking clearly close closed closest come comes coming
  completely complex cool couple course crap crazy cuz darn day days deadass decide decided deciding definitely
  difference different disagree double drop dropped dude dumb earlier early earn earned earning easy eh eight eighteen
  eighties eighty eleven empty end entire entirely erm especially exact exactly explain explained explaining extra
  fact fair false far fast faster fastest fault feel feeling feelings feels fell felt fifteen fifties fifty figure
  figured find fine first five forever forget forgot forties forty forward found four fourteen free full fun funny
  gave genuinely get gets getting give given giving glad go god goes going gone gonna good got gotta great guess guy
  guys ha haha hahaha hand hands hanging happen happened happening happens happy hard hate hated hating head hear
  heard hearing heavy hell hella hello help hey hi high higher highest highkey hilarious hit hm hmm hold holding
  honestly hope hopefully hour hours huge huh hundred hurt hurts idea imagine indulge information insane invited issue
  issues keep keeping keeps kept kid kidding kind kinda knew know knowing knows large last late later leave leaving
  left light like liked likely listen listening literal literally little lmao lmfao lol long look looked looking
  looks lose losing lost lot lots love low lower lowest lowkey mad made make makes making man many matter matters mean
  meaning means meant million mind minute minutes miss missed missing mm mmm moment month months morning move moved
  moving nah name need needed needing needs needy new newer next nice night nine nineteen nineties ninety non normal
  number obsessed obviously offended offer oh ohh ok okay old older omg one ones ooh open overstimulated part people
  percent perfect permission person pick picked picking place please point poor possible prefer preferred pretty
  previous probably problem pull pulled push pushed put putting quick quickly ran random ready real realize realized
  really reason remember return right run running runs sad said saw say saying says scared second seconds see seeing
  seem seemed seems seen send sense separate seriously set seven seventeen seventies seventy share short show showing
  shut sick side similar single sit sitting six sixteen sixties sixty slow small smaller smart sometime soon sorry
  sort sorta sound sounded sounds specifically stand standing start started starting stay stimulated stop stopped
  stopping stuck stuff stupid suck sucks suggest suggested suggests super suppose supposed sure surely take taken
  takes taking talk talked talking tell telling ten thank thanks thing things think thinking thinks third thirteen
  thirties thirty thought thousand three time times tiny tired today together told tomorrow tonight took top totally
  tried true trust truth try trying turn turned turning twelve twenties twenty twice two type uh uhh um umm understand
  upset use used using voice wait waiting wake waking walk walking wanna want wanted wanting wants watch watched
  watching way ways week weeks weird welcome went whole wild wish woke woman wonder word words work worked working
  works world worse worst wrong wtf ya yah yall yeah year years yep yes yesterday yo young yup zero
`);

// Excluded as standalone unigrams, but valid as the tail of natural compound nouns ("tube top", "phone call").
export const CompoundEdgeWords = wordSet('call part side top work');

// Light connectors allowed strictly inside multi-word phrases.
export const PhraseConnectors = wordSet('and or of for with about on in to the a my');

export const ProfanityWords = wordSet(`
  ass asshole bitch bitches blow bullshit christ cock cunt damn dick dickhead fart fuck fucked fucking jesus
  motherfucker pee poop pussy retard retarded shit shitty slut whore
`);

export const WeakEdgeWords = wordSet(`
  actually around away back basic certain down general individual mildly nice normal overall own regular specific
  typical
`);

export const ActionLeadVerbs = wordSet(`
  build building buy buying chop chopping clean cleaning clear clearing cook cooking craft crafting customize
  customizing drive driving eat eating farm farming fight fighting fix fixed fixing gather gathering grind grinding
  hack hacking hunt hunting kill killing loot looting paint painting play playing race racing raid raiding react
  reacting repair repairing rob robbing sell selling shoot shooting shop shopping smoke smoking steal stealing stream
  streaming test testing trade trading upgrade upgrading
`);

export const IntentLeadInWords = wordSet('gonna wanna need lets trying about want going');

// Spoken fillers strongly indicating a live person talking (rare in song lyrics).
const LiveSpeechMarkers = wordSet(`
  uh uhh um umm okay ok alright bro dude guys chat wait literally honestly basically actually anyway anyways hello hey
  yeah yep nah lol lmao gonna kinda sorta sorry thank thanks
`);

// Vocabulary frequently concentrated in transcribed song lyrics.
const LyricMarkers = wordSet(`
  heart love baby lonely tears broken promises demons feelings memories dreams soul pain cry goodbye forever miss
  trust afraid replaced face chest stress mess lies rhythm chorus verse melody midnight kiss fade apart rip shadows
  angel heaven scars bleed breathe
`);

const IrregularStems = pairRecord(`
  ate:eat blew:blow blowing:blow broke:break broken:break built:build caught:catch children:child chose:choose
  dead:die died:die dying:die drank:drink driven:drive drove:drive flew:fly fought:fight hid:hide hiding:hide
  paid:pay rode:ride sang:sing shot:shoot sold:sell spoke:speak stole:steal stolen:steal swam:swim threw:throw
  won:win wrote:write
`);

const ProperCasing = properCaseRecord(`
  AFK AI Apex API ATM BMW BRB CoD CPU CS2 Discord DLC DMCA DPS Elgato EMS F1 Fortnite FPS GPU GTA GTX HDMI IRL Kick
  LoL Minecraft MMO NBA NFL NoPixel NPC OBS PC PD PlayStation POV PS5 PUBG PvE PvP RAM RNG Roblox RP RPG Spotify SSD
  SUV TFT TV Twitch UFC UI URL USB Valorant VIP VOD VODs VPN VR WoW YouTube
`);

const GreetingStartPattern =
  /\b(?:good morning|what'?s good|what'?s up|hello guys|hey guys|welcome|how are you|decided to (?:kick|stream)|can you hear me|go live today)\b/iu;

const TransitionCuePattern =
  /\b(?:moving on|next video|next clip|next one|next up|next game|let'?s play|let'?s watch|let'?s check|let'?s look at|let'?s go|let'?s react|switching to|new game|alright next|okay next|speaking of|on to the next|check this out|reacting to|anyways?|hold on|okay we need|we need to|i want to buy|what was the)\b/iu;

const ExplicitMusicTagPattern = /[♪♫]|\[\s*(?:music|singing|song|lyrics)\s*\]|\(\s*(?:music|singing)\s*\)/iu;

const ConsonantClusterAllowPattern =
  /(?:ght|str|sch|tch|nds|nts|rch|nch|lch|mph|pth|rth|nth|ngth|spl|spr|scr|shr|thr|cks|cts|fts|pts|sts|sks|sps|lds|lts|rks|rts|rms|rns|mps|ngs|ld|nd|nt|st|rd|rk|rt|rm|rn|mp|ng)/iu;

export function isGreetingLine(text: string): boolean {
  return GreetingStartPattern.test(text);
}

export function isTransitionLine(text: string): boolean {
  return TransitionCuePattern.test(text);
}

export function isExplicitMusicLine(text: string): boolean {
  return ExplicitMusicTagPattern.test(text);
}

export function hasProperCasing(word: string): boolean {
  return Object.hasOwn(ProperCasing, word);
}

export function stemWord(token: string): string {
  const irregular = IrregularStems[token];
  if (irregular) return irregular;
  if (token.length <= 4) return token;

  if (token.endsWith('ies') && token.length > 5) return `${token.slice(0, -3)}y`;
  if (token.endsWith('ing') && token.length > 6) {
    const base = token.slice(0, -3);
    return base.length >= 4 && base[base.length - 1] === base[base.length - 2] ? base.slice(0, -1) : base;
  }
  if (token.endsWith('ers') && token.length > 5) return token.slice(0, -1);
  if (token.endsWith('ed') && token.length > 5) {
    const base = token.slice(0, -2);
    return base.length >= 4 && base[base.length - 1] === base[base.length - 2] ? base.slice(0, -1) : base;
  }
  if (token.endsWith('es') && token.length > 5 && !token.endsWith('ies')) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 4) return token.slice(0, -1);
  return token;
}

export function stemsOverlap(a: string, b: string): boolean {
  if (a === b) return true;
  const minLen = Math.min(a.length, b.length);
  return minLen >= 4 && (a.startsWith(b) || b.startsWith(a));
}

export function isLikelyAsrGarble(word: string, globalLineCount: number): boolean {
  if (hasProperCasing(word)) return false;
  if (/(.)\1\1/u.test(word)) return true;
  if (word.length >= 3 && !/[aeiouy]/u.test(word)) return true;
  const badCluster = word.match(/[bcdfghjklmnpqrstvwxz]{4,}/u);
  if (badCluster && !ConsonantClusterAllowPattern.test(badCluster[0])) return true;
  return word.length >= 10 && globalLineCount <= 1;
}

export function isContentToken(token: string): boolean {
  return token.length >= 3 && !/^\d+$/u.test(token) && !StopWords.has(token) && !ProfanityWords.has(token);
}

export function isPhraseEndToken(token: string): boolean {
  return isContentToken(token) || CompoundEdgeWords.has(token);
}

export function formatPhraseWords(phrase: string, capitalizeFirst: boolean): string {
  const words = phrase.trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return '';

  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      const proper = ProperCasing[lower];
      if (proper) return proper;
      if (capitalizeFirst && index === 0) return `${lower[0]!.toUpperCase()}${lower.slice(1)}`;
      return lower;
    })
    .join(' ');
}

function getRhymeTail(word: string): string | null {
  if (word.length < 4) return null;
  const match = word.match(/[aeiouy]+[bcdfghjklmnpqrstvwxz]*e?$/u);
  if (!match) return null;
  const tail = match[0].replace(/e$/u, '');
  return tail.length >= 2 ? tail : null;
}

/**
 * Scores how likely a span of transcript text is transcribed song lyrics (0..1) vs a live person speaking.
 * Combines explicit music cues, lyrical vocabulary, non-adjacent refrain/chorus hooks, rhyme cadence,
 * and the absence of live conversational fillers & questions.
 */
export function scoreLyricsLikelihood(rawText: string): number {
  if (ExplicitMusicTagPattern.test(rawText)) return 1;

  const words = tokenizeNormalized(normalizeTranscriptText(rawText));
  if (words.length < 18) return 0;

  let speechHits = 0;
  let lyricHits = 0;
  let personalPronouns = 0;

  for (const word of words) {
    if (LiveSpeechMarkers.has(word)) speechHits += 1;
    if (LyricMarkers.has(word)) lyricHits += 1;
    if (word === 'you' || word === 'your' || word === 'me' || word === 'my' || word === 'i') personalPronouns += 1;
  }

  // Count non-adjacent repeated 3-word phrases (chorus/refrain hooks), ignoring adjacent spoken stutters.
  const firstSeenTrigram = new Map<string, number>();
  let refrainCount = 0;
  for (let i = 0; i <= words.length - 3; i += 1) {
    const tri = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
    const prevPos = firstSeenTrigram.get(tri);
    if (prevPos === undefined) {
      firstSeenTrigram.set(tri, i);
    } else if (i - prevPos >= 6) {
      refrainCount += 1;
      firstSeenTrigram.set(tri, i);
    }
  }

  let rhymePairs = 0;
  for (let i = 0; i < words.length; i += 1) {
    const tailA = getRhymeTail(words[i]!);
    if (!tailA) continue;
    for (let j = i + 4; j <= Math.min(words.length - 1, i + 10); j += 1) {
      if (words[j] !== words[i] && getRhymeTail(words[j]!) === tailA) {
        rhymePairs += 1;
        break;
      }
    }
  }

  const questions = (rawText.match(/\?/gu) ?? []).length;
  const speechRate = (speechHits / words.length) * 100;
  const lyricRate = (lyricHits / words.length) * 100;
  const refrainRate = (refrainCount / words.length) * 100;
  const rhymeRate = (rhymePairs / words.length) * 100;
  const pronounRate = (personalPronouns / words.length) * 100;
  const questionPenalty = Math.min(0.35, (questions / Math.max(1, words.length / 40)) * 0.12);

  if (speechRate >= 3.2 && lyricRate < 2.5) return 0;

  const rawScore =
    Math.min(0.45, (lyricRate / 3.5) * 0.45) +
    Math.min(0.28, (refrainRate / 2.2) * 0.28) +
    Math.min(0.18, (rhymeRate / 8) * 0.18) +
    (pronounRate >= 10 ? 0.12 : 0) +
    Math.max(0, 1 - speechRate / 2.6) * 0.22 -
    Math.max(0, (speechRate - 2.2) * 0.18) -
    questionPenalty;

  return Math.max(0, Math.min(1, rawScore));
}

export function classifySectionKind(
  lines: TranscriptLine[],
  firstLine: number,
  lastLine: number,
): { kind: TranscriptSectionKind; lyricScore: number } {
  const text = lines
    .slice(firstLine, lastLine + 1)
    .map((line) => line.text)
    .join(' ');
  const lyricScore = scoreLyricsLikelihood(text);
  return { kind: lyricScore >= 0.62 ? 'lyrics' : 'speech', lyricScore };
}
