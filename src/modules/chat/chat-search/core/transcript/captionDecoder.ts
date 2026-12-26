import type { RawVttCue, TranscriptCue } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

// Kick can drop cues for a few seconds and then redraw the same rows. After a pause, a long overlap
// is a redraw, while one or two repeated words were spoken again.
const ContinuousSeconds = 1.5;
const RedrawSeconds = 30;
const MinRedrawWords = 3;
// One unmatched word can be a late speech-recognition correction. More than this is new speech.
const MaxRevisedWords = 1;

interface CaptionScreen {
  words: string[];
  end: number;
}

function splitWords(text: string): string[] {
  return text.split(/\s+/u).filter(Boolean);
}

/** Finds how many leading words of `next` are already on screen, or 0 when the screen shows new text. */
function countShownWords(shown: string[], next: string[]): { count: number; finishesWord: boolean } {
  for (let dropped = 0; dropped < shown.length; dropped += 1) {
    const kept = shown.length - dropped;
    if (kept > next.length) continue;

    let matched = 0;
    while (matched < kept - 1 && shown[dropped + matched] === next[matched]) matched += 1;
    if (matched < kept - 1) continue;

    const lastShown = shown[shown.length - 1]!;
    const lastNext = next[kept - 1]!;
    if (lastShown === lastNext) return { count: kept, finishesWord: false };
    // Words are painted in pieces, so "bro" becomes "broken" on the following cue.
    if (lastNext.startsWith(lastShown)) return { count: kept, finishesWord: true };
  }
  return { count: 0, finishesWord: false };
}

/** Tolerates a corrected word by aligning the rest of the row that stayed on screen. */
function countRevisedWords(shown: string[], next: string[]): number {
  for (let dropped = 0; dropped < shown.length; dropped += 1) {
    const kept = shown.length - dropped;
    if (kept > next.length || kept < 4) continue;
    let revised = 0;
    for (let i = 0; i < kept && revised <= MaxRevisedWords; i += 1) {
      if (shown[dropped + i] !== next[i]) revised += 1;
    }
    if (revised <= MaxRevisedWords) return kept;
  }
  return 0;
}

/**
 * Rebuilds spoken text from Kick's roll-up captions. Kick shows two rows: it paints the lower row
 * a few words at a time, then scrolls it up. Each output cue holds only words that were not on screen yet.
 */
export function decodeRollUpCaptions(rawCues: RawVttCue[]): TranscriptCue[] {
  const cues: TranscriptCue[] = [];
  const screen: CaptionScreen = { words: [], end: -Infinity };

  for (const raw of [...rawCues].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const words = splitWords(raw.text);
    if (!words.length) continue;
    const pause = raw.start - screen.end;
    const visible = pause < RedrawSeconds ? screen.words : [];
    const shown = countShownWords(visible, words);
    // One or two coincidentally repeated words can hide a longer row with a correction.
    const revised = shown.count < MinRedrawWords ? countRevisedWords(visible, words) : 0;
    const overlap = revised || shown.count;
    const count = pause < ContinuousSeconds || overlap >= MinRedrawWords ? overlap : 0;
    const last = cues[cues.length - 1];

    if (count && !revised && shown.finishesWord && last) {
      last.text = `${last.text.slice(0, last.text.lastIndexOf(' ') + 1)}${words[count - 1]!}`;
    }
    if (count < words.length) cues.push({ start: raw.start, end: raw.end, text: words.slice(count).join(' ') });
    else if (last) last.end = Math.max(last.end, raw.end);

    screen.words = words;
    screen.end = Math.max(screen.end, raw.end);
  }

  // Scrolled rows stay visible after they are spoken. End each cue when the next one starts.
  for (let i = 0; i < cues.length - 1; i += 1) {
    cues[i]!.end = Math.max(cues[i]!.start, Math.min(cues[i]!.end, cues[i + 1]!.start));
  }
  return cues;
}
