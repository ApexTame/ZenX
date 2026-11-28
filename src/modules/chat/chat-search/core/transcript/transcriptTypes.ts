export const TranscriptSeekLeadInSeconds = 4;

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
  firstCue: number;
  lastCue: number;
}

export type TranscriptSectionKind = 'speech' | 'lyrics';

export interface TranscriptSection {
  id: string;
  index: number;
  start: number;
  end: number;
  kind: TranscriptSectionKind;
  title: string;
  preview: string;
  keywords: string[];
  firstLine: number;
  lastLine: number;
}

export interface TranscriptIndex {
  cues: TranscriptCue[];
  lines: TranscriptLine[];
  normLines: string[];
  sections: TranscriptSection[];
  duration: number;
  invertedIndex: Map<string, number[]>;
  termDocFreq: Map<string, number>;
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
  fromCache?: boolean;
}

export const EmptyTranscriptIndex: TranscriptIndex = {
  cues: [],
  lines: [],
  normLines: [],
  sections: [],
  duration: 0,
  invertedIndex: new Map(),
  termDocFreq: new Map(),
  avgLineTokens: 0,
  lineTokenCounts: new Uint16Array(0),
};
