declare module 'wasm-media-encoders' {
  interface Mp3EncoderOptions {
    channels: 1 | 2;
    sampleRate: number;
    bitrate: number;
  }

  interface Mp3Encoder {
    configure(options: Mp3EncoderOptions): void;
    encode(samples: Float32Array[]): Uint8Array;
    finalize(): Uint8Array;
  }

  export function createMp3Encoder(): Promise<Mp3Encoder>;
}
