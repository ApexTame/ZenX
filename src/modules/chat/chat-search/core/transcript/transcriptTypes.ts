export const TranscriptSeekLeadInSeconds = 4;
export const TranscriptSeekTitleLimit = 44;

export type TranscriptSpeechKind = 'speech' | 'lyrics' | 'unknown';
export type TranscriptSectionKind = 'speech' | 'lyrics';

export interface SubtitleTrack {
  id: string;
  language: string;
  name: string;
  playlistUrl: string;
  isDefault: boolean;
  autoSelect: boolean;
}

export interface SubtitleSegment {
  index: number;
  url: string;
  start: number;
  end: number;
}

export interface ParsedSubtitlePlaylist {
  segments: SubtitleSegment[];
  totalSeconds: number;
}

export interface RawVttCue {
  start: number;
  end: number;
  text: string;
}

export type TranscriptCue = RawVttCue;

export interface TranscriptLine {
  id: number;
  start: number;
  end: number;
  text: string;
  kind: TranscriptSpeechKind;
  firstCue: number;
  lastCue: number;
}

export interface TranscriptSectionMoment {
  time: number;
  text: string;
}

export interface SectionSpan {
  start: number;
  end: number;
  firstLine: number;
  lastLine: number;
  kind: TranscriptSectionKind;
  actionTitle?: string;
  actionDirect?: boolean;
}

export interface TranscriptSection {
  id: string;
  index: number;
  start: number;
  end: number;
  kind: TranscriptSectionKind;
  title: string;
  preview: string;
  keywords: string[];
  moments: TranscriptSectionMoment[];
  firstLine: number;
  lastLine: number;
}

export interface TranscriptIndex {
  cues: TranscriptCue[];
  /** Compact per-cue classification: 0 = speech, 1 = lyrics, 2 = unknown. */
  cueKinds: Uint8Array;
  lines: TranscriptLine[];
  normLines: string[];
  sections: TranscriptSection[];
  duration: number;
  invertedIndex: Map<string, number[]>;
  avgLineTokens: number;
  lineTokenCounts: Uint16Array;
}

export interface TranscriptHighlight {
  start: number;
  end: number;
}

export type TranscriptMatchKind = 'browse' | 'exact' | 'fuzzy';

export interface TranscriptMatch {
  id: string;
  kind: TranscriptMatchKind;
  speechKind: TranscriptSpeechKind;
  time: number;
  end: number;
  snippet: string;
  highlights: TranscriptHighlight[];
  wholeWord?: boolean;
  score?: number;
}

export interface TranscriptSearchResult {
  matches: TranscriptMatch[];
  exactCount: number;
  fuzzyCount: number;
  mode: 'browse' | 'search';
}

export interface TranscriptLoadProgress {
  index: TranscriptIndex;
  loadedSegments: number;
  totalSegments: number;
  duration: number;
  done: boolean;
}

export const CueKindSpeech = 0;
export const CueKindLyrics = 1;
export const CueKindUnknown = 2;

export function decodeCueKind(code: number | undefined): TranscriptSpeechKind {
  if (code === CueKindLyrics) return 'lyrics';
  if (code === CueKindUnknown) return 'unknown';
  return 'speech';
}

export const EmptyTranscriptIndex: TranscriptIndex = {
  cues: [],
  cueKinds: new Uint8Array(0),
  lines: [],
  normLines: [],
  sections: [],
  duration: 0,
  invertedIndex: new Map(),
  avgLineTokens: 0,
  lineTokenCounts: new Uint16Array(0),
};
