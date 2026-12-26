declare module 'mux.js' {
  export interface Mp4Segment {
    initSegment: Uint8Array;
    data: Uint8Array;
    type?: 'audio' | 'combined' | 'video';
  }

  interface TransmuxerOptions {
    keepOriginalTimestamps?: boolean;
    remux?: boolean;
  }

  export interface Transmuxer {
    on(event: 'data', listener: (segment: Mp4Segment) => void): void;
    off(event: 'data', listener?: (segment: Mp4Segment) => void): void;
    push(data: Uint8Array): void;
    flush(): void;
  }

  interface TransmuxerConstructor {
    new (options?: TransmuxerOptions): Transmuxer;
  }

  const muxjs: {
    mp4: {
      Transmuxer: TransmuxerConstructor;
    };
  };

  export default muxjs;
}
