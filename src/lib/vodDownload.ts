import muxjs from 'mux.js';
import type { VodDownloadFormat, VodSegment, VodVariant } from '~/common/vodDownload';
import { parseVodMasterPlaylist, parseVodMediaPlaylist, selectVodSegments } from '~/common/vodDownload';

interface VodDownloadProgress {
  completedSegments: number;
  totalSegments: number;
  downloadedBytes: number;
}

interface VodDownloadOptions {
  variant: VodVariant;
  format: VodDownloadFormat;
  fileName: string;
  start: number;
  end: number;
  pageDocument: Document;
  signal: AbortSignal;
  onProgress: (progress: VodDownloadProgress) => void;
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

const parallelSegmentRequests = 4;

function toWritableChunk(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(data.byteLength);
  chunk.set(data);
  return chunk;
}

function getFileType(format: VodDownloadFormat): { description: string; mime: string; extension: string } {
  return format === 'mp4'
    ? { description: 'MP4 video', mime: 'video/mp4', extension: '.mp4' }
    : { description: 'MPEG transport stream', mime: 'video/mp2t', extension: '.ts' };
}

function createPickerWriter(handle: FileSystemFileHandle): Promise<DownloadWriter> {
  return handle.createWritable().then((stream) => ({
    write: (data): Promise<void> => stream.write(toWritableChunk(data)),
    complete: (): Promise<void> => stream.close(),
    abort: (): Promise<void> => stream.abort(),
  }));
}

async function createTemporaryWriter(fileName: string, mime: string, pageDocument: Document): Promise<DownloadWriter> {
  const directory = await navigator.storage.getDirectory();
  const temporaryName = `zenx-${crypto.randomUUID()}.download`;
  const handle = await directory.getFileHandle(temporaryName, { create: true });
  const stream = await handle.createWritable();

  const removeTemporaryFile = (): void => {
    void directory.removeEntry(temporaryName).catch((): void => undefined);
  };

  return {
    write: (data): Promise<void> => stream.write(toWritableChunk(data)),
    async complete(): Promise<void> {
      await stream.close();
      const file = await handle.getFile();
      const url = URL.createObjectURL(new Blob([file], { type: mime }));
      const link = pageDocument.createElement('a');
      link.download = fileName;
      link.href = url;
      link.click();
      pageDocument.defaultView?.setTimeout((): void => {
        URL.revokeObjectURL(url);
        removeTemporaryFile();
      }, 60_000);
    },
    async abort(): Promise<void> {
      await stream.abort().catch((): void => undefined);
      removeTemporaryFile();
    },
  };
}

async function createDownloadWriter(
  fileName: string,
  format: VodDownloadFormat,
  pageDocument: Document,
): Promise<DownloadWriter> {
  const fileType = getFileType(format);
  const pageWindow = pageDocument.defaultView as SavePickerWindow | null;
  const picker = pageWindow?.showSaveFilePicker;

  if (picker && pageWindow) {
    const handle = await picker.call(pageWindow, {
      suggestedName: fileName,
      types: [{ description: fileType.description, accept: { [fileType.mime]: [fileType.extension] } }],
    });
    return createPickerWriter(handle);
  }

  return createTemporaryWriter(fileName, fileType.mime, pageDocument);
}

async function fetchSegment(segment: VodSegment, signal: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(segment.url, { signal });
  if (!response.ok) throw new Error(`Kick returned ${response.status} for a VOD segment.`);
  return new Uint8Array(await response.arrayBuffer());
}

function transmuxSegment(
  transmuxer: InstanceType<typeof muxjs.mp4.Transmuxer>,
  source: Uint8Array,
  includeInitialization: boolean,
): Uint8Array[] {
  const output: Uint8Array[] = [];
  const collect = (segment: { initSegment: Uint8Array; data: Uint8Array }): void => {
    if (includeInitialization && output.length === 0) output.push(segment.initSegment);
    output.push(segment.data);
  };

  transmuxer.on('data', collect);
  transmuxer.push(source);
  transmuxer.flush();
  transmuxer.off('data', collect);
  return output;
}

async function writeSegments(
  options: VodDownloadOptions,
  writer: DownloadWriter,
  segments: VodSegment[],
): Promise<void> {
  const transmuxer =
    options.format === 'mp4' ? new muxjs.mp4.Transmuxer({ keepOriginalTimestamps: false, remux: true }) : null;
  let initializationWritten = false;
  let downloadedBytes = 0;
  let completedSegments = 0;

  for (let index = 0; index < segments.length; index += parallelSegmentRequests) {
    const batch = segments.slice(index, index + parallelSegmentRequests);
    const sources = await Promise.all(batch.map((segment) => fetchSegment(segment, options.signal)));

    for (const source of sources) {
      if (options.signal.aborted) throw new DOMException('The VOD download was cancelled.', 'AbortError');
      downloadedBytes += source.byteLength;

      if (transmuxer) {
        const chunks = transmuxSegment(transmuxer, source, !initializationWritten);
        for (const chunk of chunks) await writer.write(chunk);
        if (chunks.length > 0) initializationWritten = true;
      } else {
        await writer.write(source);
      }

      completedSegments += 1;
      options.onProgress({ completedSegments, totalSegments: segments.length, downloadedBytes });
    }
  }

  if (transmuxer && !initializationWritten) throw new Error('The selected VOD range could not be converted to MP4.');
}

export async function downloadVod(options: VodDownloadOptions): Promise<void> {
  const writer = await createDownloadWriter(options.fileName, options.format, options.pageDocument);

  try {
    const playlistResponse = await fetch(options.variant.playlistUrl, { signal: options.signal });
    if (!playlistResponse.ok) throw new Error(`Kick returned ${playlistResponse.status} for the VOD playlist.`);

    const playlist = await playlistResponse.text();
    const allSegments = parseVodMediaPlaylist(playlist, options.variant.playlistUrl);
    const segments = selectVodSegments(allSegments, options.start, options.end);
    if (segments.length === 0) throw new Error('The selected VOD range does not contain any video segments.');

    await writeSegments(options, writer, segments);
    await writer.complete();
  } catch (error: unknown) {
    await writer.abort().catch((): void => undefined);
    throw error;
  }
}

export async function loadVodVariants(manifestUrl: string, signal?: AbortSignal): Promise<VodVariant[]> {
  const response = await fetch(manifestUrl, { signal });
  if (!response.ok) throw new Error(`Kick returned ${response.status} for the VOD qualities.`);
  return parseVodMasterPlaylist(await response.text(), manifestUrl);
}
