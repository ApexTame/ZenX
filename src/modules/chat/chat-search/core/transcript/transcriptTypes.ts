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

export interface RawVttCue {
  start: number;
  end: number;
  text: string;
}

export interface TranscriptChunk {
  id: number;
  time: number;
  spokenEnd: number;
  end: number;
  text: string;
}

export interface TranscriptBrowseBlock {
  id: string;
  time: number;
  end: number;
  text: string;
}

export interface TranscriptIndex {
  chunks: TranscriptChunk[];
  browseBlocks: TranscriptBrowseBlock[];
  fullText: string;
  normText: string;
  normToRaw: Int32Array;
  chunkOffsets: number[];
}

export interface TranscriptHighlight {
  start: number;
  end: number;
}

export interface TranscriptMatch {
  id: string;
  time: number;
  end: number;
  snippet: string;
  highlights: TranscriptHighlight[];
  wholeWord?: boolean;
}

export interface TranscriptSearchResult {
  matches: TranscriptMatch[];
  mode: 'browse' | 'exact' | 'nearby';
}

export interface TranscriptLoadProgress {
  index: TranscriptIndex;
  loadedSegments: number;
  totalSegments: number;
  done: boolean;
}

export const EmptyTranscriptIndex: TranscriptIndex = {
  chunks: [],
  browseBlocks: [],
  fullText: '',
  normText: '',
  normToRaw: new Int32Array(0),
  chunkOffsets: [],
};
