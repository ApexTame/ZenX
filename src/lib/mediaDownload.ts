import type muxjs from 'mux.js';
import { formatLocaleDecimal } from '~/common/locale';

export type MediaDownloadFormat = 'mp4' | 'mp3';

export interface MediaVariant {
  id: string;
  label: string;
  width: number;
  height: number;
  frameRate: number;
  bandwidth: number;
  playlistUrl: string;
}

export interface MediaSegment {
  url: string;
  duration: number;
  start: number;
  end: number;
  byteRange?: { offset: number; length: number };
}

interface MediaDownloadProgress {
  completedSegments: number;
  totalSegments: number;
  downloadedBytes: number;
}

interface MediaDownloadOptions {
  variant: MediaVariant;
  format: MediaDownloadFormat;
  fileName: string;
  start: number;
  end: number;
  pageDocument: Document;
  signal: AbortSignal;
  onProgress: (progress: MediaDownloadProgress) => void;
  useFilePicker?: boolean;
  duration?: number;
}

interface DownloadWriter {
  write: (data: Uint8Array) => Promise<void>;
  complete: () => Promise<void>;
  abort: () => Promise<void>;
}

interface SavePickerWindow extends Window {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle>;
}

interface TransmuxedSegment {
  initSegment: Uint8Array;
  data: Uint8Array;
  type?: 'audio' | 'combined' | 'video';
}

interface Mp4MetadataBox {
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
}

interface Mp4Duration {
  seconds: number;
  movieTimescale: number;
}

const parallelSegmentRequests = 4;
const recordingPathPattern = /\/ivs\/v1\//u;
const temporaryFilePattern = /^zenx-[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\.download$/u;
const downloadGracePeriod = 60_000;
let checkedTemporaryFiles = false;

function parseAttributes(value: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/gu;

  for (const match of value.matchAll(pattern)) {
    const key = match[1];
    const rawValue = match[2];
    if (key && rawValue) attributes[key] = rawValue.replace(/^"|"$/gu, '');
  }

  return attributes;
}

function readNumber(value: string | undefined): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export function parseMediaMasterPlaylist(playlist: string, manifestUrl: string): MediaVariant[] {
  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const variants: MediaVariant[] = [];
  const separateAudio = new Set<string>();
  const muxedAudio = new Set<string>();
  let skippedSeparateAudio = false;

  // Audio renditions can follow the variants that reference them. A missing URI means in-band audio.
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('#EXT-X-MEDIA:')) continue;
    const attributes = parseAttributes(line.slice('#EXT-X-MEDIA:'.length));
    const group = attributes['GROUP-ID'];
    if (attributes.TYPE !== 'AUDIO' || !group) continue;
    if (attributes.URI) separateAudio.add(group);
    else muxedAudio.add(group);
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]?.trim() ?? '';
    if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;

    const attributes = parseAttributes(line.slice('#EXT-X-STREAM-INF:'.length));
    if (separateAudio.has(attributes.AUDIO) && !muxedAudio.has(attributes.AUDIO)) {
      skippedSeparateAudio = true;
      continue;
    }
    const playlistLine = lines.slice(index + 1).find((candidate) => candidate.trim() && !candidate.startsWith('#'));
    if (!playlistLine) continue;

    const [width = 0, height = 0] = (attributes.RESOLUTION ?? '').split('x').map(Number);
    const frameRate = readNumber(attributes['FRAME-RATE']);
    const label =
      attributes.VIDEO || attributes.NAME || (Number.isFinite(height) && height > 0 ? `${height}p` : 'Source');
    const playlistUrl = new URL(playlistLine.trim(), manifestUrl).href;

    variants.push({
      id: `${label}-${variants.length}`,
      label,
      width: Number.isFinite(width) ? width : 0,
      height: Number.isFinite(height) ? height : 0,
      frameRate,
      bandwidth: readNumber(attributes.BANDWIDTH),
      playlistUrl,
    });
  }

  if (!variants.length && skippedSeparateAudio) {
    throw new Error('Downloads with separate audio and video playlists are not supported.');
  }
  return variants;
}

export function parseMediaPlaylist(playlist: string, playlistUrl: string): MediaSegment[] {
  if (/#EXT-X-KEY:(?!METHOD=NONE(?:,|$))/mu.test(playlist) || playlist.includes('#EXT-X-MAP:')) {
    throw new Error('This video format is not supported for download.');
  }
  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const segments: MediaSegment[] = [];
  let pendingDuration = 0;
  let elapsed = 0;
  let range: { offset?: number; length: number } | undefined;
  // Kick stitches ads between recording segments. They shift the selected range and break the output timeline.
  const hasRecording = lines.some((rawLine) => {
    const line = rawLine.trim();
    return line && !line.startsWith('#') && recordingPathPattern.test(new URL(line, playlistUrl).pathname);
  });

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('#EXT-X-BYTERANGE:')) {
      const [length, offset] = line.slice('#EXT-X-BYTERANGE:'.length).split('@').map(Number);
      if (
        !Number.isSafeInteger(length) ||
        length <= 0 ||
        (offset !== undefined && (!Number.isSafeInteger(offset) || offset < 0))
      ) {
        throw new Error('The video contains an invalid byte range.');
      }
      range = { length, offset };
      continue;
    }
    if (line.startsWith('#EXTINF:')) {
      pendingDuration = readNumber(line.slice('#EXTINF:'.length).split(',')[0]);
      continue;
    }
    if (!line || line.startsWith('#') || pendingDuration <= 0) continue;
    const source = new URL(line, playlistUrl);
    if (hasRecording && !recordingPathPattern.test(source.pathname)) {
      pendingDuration = 0;
      range = undefined;
      continue;
    }

    const start = elapsed;
    elapsed += pendingDuration;
    const url = source.href;
    let byteRange: MediaSegment['byteRange'];
    if (range) {
      const previous = segments.at(-1);
      const offset =
        range.offset ??
        (previous?.url === url && previous.byteRange
          ? previous.byteRange.offset + previous.byteRange.length
          : undefined);
      if (offset === undefined) throw new Error('The video byte range is missing its offset.');
      byteRange = { offset, length: range.length };
    }
    segments.push({
      url,
      duration: pendingDuration,
      start,
      end: elapsed,
      ...(byteRange ? { byteRange } : {}),
    });
    pendingDuration = 0;
    range = undefined;
  }

  return segments;
}

export function selectMediaSegments(segments: MediaSegment[], start: number, end: number): MediaSegment[] {
  return segments.filter((segment) => segment.end > start && segment.start < end);
}

export function formatMediaDownloadTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3_600);
  const minutes = Math.floor((safeSeconds % 3_600) / 60);
  const remainder = safeSeconds % 60;
  return [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':');
}

export function sanitizeMediaFileName(value: string): string {
  const printableValue = [...value].filter((character) => character.charCodeAt(0) >= 32).join('');
  const sanitized = printableValue
    .replace(/[<>:"/\\|?*]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[. ]+$/gu, '')
    .slice(0, 120);
  return sanitized || 'kick-video';
}

export function estimateMediaDownloadBytes(
  variant: Pick<MediaVariant, 'bandwidth'>,
  duration: number,
  format: MediaDownloadFormat = 'mp4',
): number {
  const bitrate = format === 'mp3' ? 192_000 : variant.bandwidth;
  return Math.max(0, (bitrate * duration) / 8);
}

export function formatMediaDownloadBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown size';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1_024)), units.length - 1);
  const value = bytes / 1_024 ** unitIndex;
  const digits = value >= 10 || unitIndex === 0 ? 0 : 1;
  return `${formatLocaleDecimal(value, digits)} ${units[unitIndex]}`;
}

function toWritableChunk(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(data.byteLength);
  chunk.set(data);
  return chunk;
}

function getFileType(format: MediaDownloadFormat): { description: string; mime: string; extension: string } {
  return format === 'mp4'
    ? { description: 'MP4 video', mime: 'video/mp4', extension: '.mp4' }
    : { description: 'MP3 audio', mime: 'audio/mpeg', extension: '.mp3' };
}

async function createPickerWriter(handle: FileSystemFileHandle): Promise<DownloadWriter> {
  const stream = await handle.createWritable();
  return {
    write: (data): Promise<void> => stream.write(toWritableChunk(data)),
    complete: (): Promise<void> => stream.close(),
    abort: (): Promise<void> => stream.abort(),
  };
}

async function removeAbandonedDownloads(directory: FileSystemDirectoryHandle): Promise<void> {
  for await (const name of directory.keys()) {
    if (!temporaryFilePattern.test(name)) continue;
    await navigator.locks
      .request(name, { ifAvailable: true }, async (lock) => {
        if (!lock) return;
        const handle = await directory.getFileHandle(name);
        const file = await handle.getFile();
        if (Date.now() - file.lastModified >= downloadGracePeriod) await directory.removeEntry(name);
      })
      .catch((): void => undefined);
  }
}

// Hold the lock through the browser's download handoff. Closing the page releases it for a later sweep.
function lockTemporaryFile(name: string): Promise<() => void> {
  return new Promise((resolve, reject) => {
    navigator.locks.request(name, () => new Promise<void>((release) => resolve(release))).catch(reject);
  });
}

async function createTemporaryWriter(fileName: string, mime: string, pageDocument: Document): Promise<DownloadWriter> {
  const directory = await navigator.storage.getDirectory();
  if (!checkedTemporaryFiles && navigator.locks) {
    checkedTemporaryFiles = true;
    removeAbandonedDownloads(directory).catch((): void => undefined);
  }
  const temporaryName = `zenx-${crypto.randomUUID()}.download`;
  const release = navigator.locks ? await lockTemporaryFile(temporaryName) : undefined;
  const removeTemporaryFile = async (): Promise<void> => {
    await directory.removeEntry(temporaryName).catch((): void => undefined);
    release?.();
  };
  let handle: FileSystemFileHandle;
  let stream: FileSystemWritableFileStream;
  try {
    handle = await directory.getFileHandle(temporaryName, { create: true });
    stream = await handle.createWritable();
  } catch (error) {
    await removeTemporaryFile();
    throw error;
  }

  return {
    write: (data): Promise<void> => stream.write(toWritableChunk(data)),
    async complete(): Promise<void> {
      await stream.close();
      const file = await handle.getFile();
      const link = pageDocument.createElement('a');
      const url = URL.createObjectURL(new Blob([file], { type: mime }));
      const dispose = (): void => {
        URL.revokeObjectURL(url);
        removeTemporaryFile();
      };
      try {
        link.download = fileName;
        link.href = url;
        pageDocument.body.append(link);
        link.click();
        setTimeout(dispose, downloadGracePeriod);
      } catch (error) {
        URL.revokeObjectURL(url);
        throw error;
      } finally {
        link.remove();
      }
    },
    async abort(): Promise<void> {
      await stream.abort().catch((): void => undefined);
      await removeTemporaryFile();
    },
  };
}

async function createDownloadWriter({
  fileName,
  format,
  pageDocument,
  useFilePicker = true,
}: MediaDownloadOptions): Promise<DownloadWriter> {
  const fileType = getFileType(format);
  const pageWindow = pageDocument.defaultView as SavePickerWindow | null;
  const picker = pageWindow?.showSaveFilePicker;

  if (useFilePicker && picker && pageWindow) {
    try {
      const handle = await picker.call(pageWindow, {
        suggestedName: fileName,
        types: [{ description: fileType.description, accept: { [fileType.mime]: [fileType.extension] } }],
      });
      return createPickerWriter(handle);
    } catch (error: unknown) {
      if (!(error instanceof DOMException) || !['SecurityError', 'NotAllowedError'].includes(error.name)) throw error;
    }
  }

  return createTemporaryWriter(fileName, fileType.mime, pageDocument);
}

async function fetchSegment(segment: MediaSegment, signal: AbortSignal): Promise<Uint8Array> {
  const range = segment.byteRange;
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(segment.url, {
        signal,
        cache: range ? 'no-store' : 'default',
        headers: range ? { Range: `bytes=${range.offset}-${range.offset + range.length - 1}` } : undefined,
      });
      if (!response.ok) throw new Error(`Kick returned ${response.status} for a video segment.`);
      const data = new Uint8Array(await response.arrayBuffer());
      if (!range) return data;
      const content = response.status === 206 ? data : data.slice(range.offset, range.offset + range.length);
      if (content.byteLength !== range.length) throw new Error('Kick returned an incomplete video segment.');
      return content;
    } catch (error: unknown) {
      signal.throwIfAborted();
      if (attempt >= 2 || !(error instanceof TypeError)) throw error;
    }
  }
}

async function* downloadSegments(
  segments: MediaSegment[],
  { signal, onProgress }: MediaDownloadOptions,
): AsyncGenerator<Uint8Array, void, void> {
  let completedSegments = 0;
  let downloadedBytes = 0;
  const transfer = new AbortController();
  const fetchSignal = AbortSignal.any([signal, transfer.signal]);

  for (let index = 0; index < segments.length; index += parallelSegmentRequests) {
    signal.throwIfAborted();
    const batch = segments.slice(index, index + parallelSegmentRequests);
    const sources = await Promise.all(batch.map((segment) => fetchSegment(segment, fetchSignal))).catch(
      (error: unknown) => {
        transfer.abort();
        throw error;
      },
    );

    for (const source of sources) {
      signal.throwIfAborted();
      yield source;
      // Report progress only after the caller has converted and written this segment.
      completedSegments += 1;
      downloadedBytes += source.byteLength;
      onProgress({ completedSegments, totalSegments: segments.length, downloadedBytes });
    }
  }
}

function transmuxSegment(
  transmuxer: InstanceType<typeof muxjs.mp4.Transmuxer>,
  source: Uint8Array,
): TransmuxedSegment[] {
  const output: TransmuxedSegment[] = [];
  const collect = (segment: TransmuxedSegment): void => {
    output.push(segment);
  };

  transmuxer.on('data', collect);
  try {
    transmuxer.push(source);
    transmuxer.flush();
    return output;
  } finally {
    transmuxer.off('data', collect);
  }
}

function joinChunks(...chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.byteLength, 0));
  let offset = 0;
  chunks.forEach((chunk) => {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  });
  return output;
}

function rewriteDurationHeader(
  box: Uint8Array<ArrayBuffer>,
  type: 'mvhd' | 'tkhd' | 'mdhd',
  seconds: number,
  movieTimescale: number,
): { box: Uint8Array<ArrayBuffer>; timescale: number } {
  const header = new DataView(box.buffer, box.byteOffset, box.byteLength);
  const version = header.getUint8(8);
  if (version !== 0 && version !== 1) throw new Error('The MP4 header version is unsupported.');
  const timescale = type === 'tkhd' ? movieTimescale : header.getUint32(version === 0 ? 20 : 28);
  if (!timescale) throw new Error('The MP4 timescale is missing.');
  // Version 1 widens the creation and modification timestamps before these fields.
  let durationOffset = (type === 'tkhd' ? 28 : 24) + (version === 1 ? 8 : 0);
  const duration = Math.round(seconds * timescale);
  // Preserve file offsets unless a long VOD needs 64-bit durations.
  if (version === 0 && duration >= 0xffffffff) {
    const expanded = new Uint8Array(box.length + 12);
    const expandedView = new DataView(expanded.buffer);
    expanded.set(box.subarray(0, 12));
    expanded[8] = 1;
    expandedView.setBigUint64(12, BigInt(header.getUint32(12)));
    expandedView.setBigUint64(20, BigInt(header.getUint32(16)));
    expanded.set(box.subarray(20, durationOffset), 28);
    expanded.set(box.subarray(durationOffset + 4), durationOffset + 16);
    box = expanded;
    durationOffset += 8;
  }
  const updated = new DataView(box.buffer, box.byteOffset, box.byteLength);
  if (box[8] === 0) updated.setUint32(durationOffset, duration);
  else updated.setBigUint64(durationOffset, BigInt(duration));
  return { box, timescale };
}

function* readMp4MetadataBoxes(bytes: Uint8Array): Generator<Mp4MetadataBox, void, void> {
  let offset = 0;

  while (offset < bytes.length) {
    const header = readMp4BoxHeader(bytes.subarray(offset));
    if (!header) throw new Error('The MP4 header is incomplete.');
    if (header.extended || header.size === 0 || offset + header.size > bytes.length) {
      throw new Error('The MP4 header is invalid.');
    }

    yield { type: header.type, bytes: bytes.slice(offset, offset + header.size) };
    offset += header.size;
  }
}

function updateMp4Metadata(bytes: Uint8Array, duration: Mp4Duration): Uint8Array {
  const updatedBoxes: Uint8Array[] = [];

  for (const box of readMp4MetadataBoxes(bytes)) {
    let updatedBytes = box.bytes;

    switch (box.type) {
      // Movie, track and media containers hold nested metadata boxes.
      case 'moov':
      case 'trak':
      case 'mdia': {
        const containerHeader = box.bytes.subarray(0, 8);
        const children = box.bytes.subarray(8);
        updatedBytes = joinChunks(containerHeader, updateMp4Metadata(children, duration));
        break;
      }
      // Movie, track and media headers contain duration fields.
      case 'mvhd':
      case 'tkhd':
      case 'mdhd': {
        const updated = rewriteDurationHeader(box.bytes, box.type, duration.seconds, duration.movieTimescale);
        updatedBytes = updated.box;
        if (box.type === 'mvhd') duration.movieTimescale = updated.timescale;
        break;
      }
    }

    // A 64-bit duration can enlarge a header and its containing boxes.
    const updatedHeader = new DataView(updatedBytes.buffer, updatedBytes.byteOffset, updatedBytes.byteLength);
    updatedHeader.setUint32(0, updatedBytes.length);
    updatedBoxes.push(updatedBytes);
  }

  return joinChunks(...updatedBoxes);
}

export function setMp4Duration(initialization: Uint8Array, seconds: number): Uint8Array {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('The video duration is invalid.');
  return updateMp4Metadata(initialization, { seconds, movieTimescale: 0 });
}

async function writeMp4Segments(
  options: MediaDownloadOptions,
  writer: DownloadWriter,
  segments: MediaSegment[],
): Promise<void> {
  const { default: muxjs } = await import('mux.js');
  options.signal.throwIfAborted();
  const transmuxer = new muxjs.mp4.Transmuxer({ keepOriginalTimestamps: false, remux: true });
  let initializationWritten = false;
  const duration = options.duration ?? segments.reduce((total, segment) => total + segment.duration, 0);

  for await (const source of downloadSegments(segments, options)) {
    const output = transmuxSegment(transmuxer, source);
    for (const segment of output) {
      if (!initializationWritten) {
        await writer.write(setMp4Duration(segment.initSegment, duration));
        initializationWritten = true;
      }
      await writer.write(segment.data);
    }
  }

  if (!initializationWritten) throw new Error('The selected video range could not be converted to MP4.');
}

async function writeMp3Segments(
  options: MediaDownloadOptions,
  writer: DownloadWriter,
  segments: MediaSegment[],
): Promise<void> {
  const pageWindow = options.pageDocument.defaultView;
  if (!pageWindow) throw new Error('MP3 conversion is unavailable in this window.');

  const [muxjs, createMp3Encoder] = await Promise.all([
    import('mux.js').then((module) => module.default),
    import('wasm-media-encoders').then((module) => module.createMp3Encoder),
  ]);
  options.signal.throwIfAborted();
  const encoder = await createMp3Encoder();
  const audioContext = new pageWindow.AudioContext();
  const transmuxer = new muxjs.mp4.Transmuxer({ keepOriginalTimestamps: false, remux: false });
  let encoderConfigured = false;
  let encodedAudio = false;

  try {
    for await (const source of downloadSegments(segments, options)) {
      const audioSegment = transmuxSegment(transmuxer, source).find((segment) => segment.type === 'audio');
      if (audioSegment) {
        const media = joinChunks(audioSegment.initSegment, audioSegment.data);
        const audio = await audioContext.decodeAudioData(media.buffer);
        const channels = Math.min(2, audio.numberOfChannels) as 1 | 2;
        if (!encoderConfigured) {
          encoder.configure({ channels, sampleRate: audio.sampleRate, bitrate: 192 });
          encoderConfigured = true;
        }

        const samples = Array.from({ length: channels }, (_, channel) => audio.getChannelData(channel));
        const encoded = encoder.encode(samples);
        if (encoded.length) {
          await writer.write(encoded);
          encodedAudio = true;
        }
      }
    }

    if (!encoderConfigured) throw new Error('The selected video range does not contain a supported audio track.');
    const finalChunk = encoder.finalize();
    if (finalChunk.length) {
      await writer.write(finalChunk);
      encodedAudio = true;
    }
    if (!encodedAudio) throw new Error('The selected video range could not be converted to MP3.');
  } finally {
    await audioContext.close();
  }
}

function readMp4BoxHeader(bytes: Uint8Array): { type: string; size: number; extended: boolean } | null {
  if (bytes.length < 8) return null;
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const extended = header.getUint32(0) === 1;
  if (extended && bytes.length < 16) return null;
  const size = extended ? Number(header.getBigUint64(8)) : header.getUint32(0);
  const minimumSize = extended ? 16 : 8;
  if ((size !== 0 || extended) && (!Number.isSafeInteger(size) || size < minimumSize)) {
    throw new Error('The MP4 box size is invalid.');
  }
  return { type: String.fromCharCode(...bytes.subarray(4, 8)), size, extended };
}

async function writeMp4File(response: Response, options: MediaDownloadOptions, writer: DownloadWriter): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The clip download is empty.');
  let pendingBytes: Uint8Array = new Uint8Array();
  // Only movie metadata is buffered; media payloads are written as chunks arrive.
  let remainingBoxBytes = 0;
  let movieHeaderWritten = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      options.signal.throwIfAborted();
      if (options.duration === undefined) {
        await writer.write(value);
        continue;
      }
      pendingBytes = pendingBytes.length ? joinChunks(pendingBytes, value) : value;
      while (pendingBytes.length) {
        if (remainingBoxBytes > 0) {
          const length = Math.min(remainingBoxBytes, pendingBytes.length);
          await writer.write(pendingBytes.subarray(0, length));
          pendingBytes = pendingBytes.subarray(length);
          remainingBoxBytes -= length;
          continue;
        }
        const box = readMp4BoxHeader(pendingBytes);
        if (!box) break;
        const { type, size, extended } = box;
        if (type === 'moov') {
          if (!size || extended) throw new Error('The MP4 movie header is unsupported.');
          if (pendingBytes.length < size) break;
          const corrected = setMp4Duration(pendingBytes.subarray(0, size), options.duration);
          if (corrected.length !== size) throw new Error('The clip duration exceeds the MP4 header capacity.');
          await writer.write(corrected);
          pendingBytes = pendingBytes.subarray(size);
          movieHeaderWritten = true;
        } else {
          remainingBoxBytes = size || Number.POSITIVE_INFINITY;
        }
      }
    }
    if (
      options.duration !== undefined &&
      (pendingBytes.length || (remainingBoxBytes > 0 && Number.isFinite(remainingBoxBytes)) || !movieHeaderWritten)
    ) {
      throw new Error('The downloaded MP4 is incomplete.');
    }
  } finally {
    await reader.cancel().catch((): void => undefined);
    reader.releaseLock();
  }
}

export async function downloadMedia(options: MediaDownloadOptions): Promise<void> {
  const writer = await createDownloadWriter(options);

  try {
    const playlistResponse = await fetch(options.variant.playlistUrl, { signal: options.signal });
    if (!playlistResponse.ok) throw new Error(`Kick returned ${playlistResponse.status} for the video playlist.`);

    if (options.format === 'mp4' && new URL(options.variant.playlistUrl).pathname.endsWith('.mp4')) {
      await writeMp4File(playlistResponse, options, writer);
    } else {
      const playlist = await playlistResponse.text();
      const allSegments = parseMediaPlaylist(playlist, playlistResponse.url || options.variant.playlistUrl);
      const segments = selectMediaSegments(allSegments, options.start, options.end);
      if (segments.length === 0) throw new Error('The selected video range does not contain any video segments.');

      if (options.format === 'mp4') await writeMp4Segments(options, writer, segments);
      else await writeMp3Segments(options, writer, segments);
    }
    options.signal.throwIfAborted();
    await writer.complete();
  } catch (error: unknown) {
    await writer.abort().catch((): void => undefined);
    throw error;
  }
}

export async function loadMediaVariants(manifestUrl: string, signal?: AbortSignal): Promise<MediaVariant[]> {
  const response = await fetch(manifestUrl, { signal });
  if (!response.ok) throw new Error(`Kick returned ${response.status} for the video qualities.`);
  const playlist = await response.text();
  const url = response.url || manifestUrl;
  const variants = parseMediaMasterPlaylist(playlist, url);
  if (!variants.length && playlist.includes('#EXTINF:') && parseMediaPlaylist(playlist, url).length) {
    return [{ id: 'source', label: 'Source', width: 0, height: 0, frameRate: 0, bandwidth: 0, playlistUrl: url }];
  }
  return variants;
}
