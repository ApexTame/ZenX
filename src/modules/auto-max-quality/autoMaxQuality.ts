interface PlaylistVariant {
  informationIndex: number;
  sourceIndex: number;
  height: number;
  frameRate: number;
  bandwidth: number;
}

export function keepHighestQualityVariant(playlist: string): string {
  if (!playlist.includes('#EXTM3U') || !playlist.includes('#EXT-X-STREAM-INF:')) return playlist;

  const parseAttributes = (line: string): Record<string, string> => {
    const attributes: Record<string, string> = {};
    const source = line.slice(line.indexOf(':') + 1);
    const pattern = /([A-Z0-9-]+)=("(?:[^"\\]|\\.)*"|[^,]*)/gu;
    let match = pattern.exec(source);

    while (match) {
      attributes[match[1]] = match[2].replace(/^"|"$/gu, '');
      match = pattern.exec(source);
    }

    return attributes;
  };
  const readHeight = (...values: string[]): number => {
    for (const value of values) {
      const resolution = value.match(/\d{2,5}x(\d{2,5})/iu);
      if (resolution) return Number(resolution[1]);

      const label = value.match(/(?:^|\D)(\d{3,4})p(?:\d+)?(?:\D|$)/iu);
      if (label) return Number(label[1]);
    }

    return 0;
  };
  const compareQuality = (first: PlaylistVariant, second: PlaylistVariant): number =>
    first.height - second.height || first.frameRate - second.frameRate || first.bandwidth - second.bandwidth;

  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const variants: PlaylistVariant[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;

    const attributes = parseAttributes(line);
    let sourceIndex = index + 1;

    while (sourceIndex < lines.length && (!lines[sourceIndex].trim() || lines[sourceIndex].startsWith('#'))) {
      sourceIndex += 1;
    }

    if (sourceIndex >= lines.length) continue;

    variants.push({
      informationIndex: index,
      sourceIndex,
      height: readHeight(
        attributes.RESOLUTION ?? '',
        attributes.NAME ?? '',
        attributes.VIDEO ?? '',
        lines[sourceIndex],
      ),
      frameRate: Number(attributes['FRAME-RATE']) || 0,
      bandwidth: Number(attributes['AVERAGE-BANDWIDTH'] ?? attributes.BANDWIDTH) || 0,
    });
    index = sourceIndex;
  }

  if (variants.length < 2) return playlist;

  const highest = variants.reduce((current, candidate) =>
    compareQuality(candidate, current) > 0 ? candidate : current,
  );
  const removedLines = new Set<number>();

  for (const variant of variants) {
    if (variant === highest) continue;
    removedLines.add(variant.informationIndex);
    removedLines.add(variant.sourceIndex);
  }

  return `${lines
    .filter((_, index) => !removedLines.has(index))
    .join('\n')
    .replace(/\n*$/u, '')}\n`;
}

const ivsWorkerPattern = /(?:amazon[-.]ivs|ivs[^/]*worker|worker[^/]*ivs)/iu;
const controlMessage = '__zenx_max_quality__';
const startupTimeout = 1500;

interface QualityController {
  setEnabled: (enabled: boolean) => void;
}

interface WorkerWindow extends Window {
  Worker: typeof Worker;
}

function runWorkerBridge(
  originalWorkerUrl: string,
  rewritePlaylist: (playlist: string) => string,
  messageName: string,
  timeout: number,
): void {
  const workerOrigin = new URL(originalWorkerUrl).origin;
  const nativeFetch = self.fetch.bind(self);
  const queuedMessages: MessageEventInit[] = [];
  let enabled = false;
  let started = false;

  const getUrl = (input: RequestInfo | URL): string => {
    if (typeof input === 'string') return new URL(input, workerOrigin).href;
    if (input instanceof Request) return new URL(input.url, workerOrigin).href;
    return input.href;
  };

  const getInput = (input: RequestInfo | URL): RequestInfo | URL => {
    if (typeof input === 'string') return getUrl(input);
    if (!(input instanceof Request)) return input;

    const url = getUrl(input);
    return url === input.url ? input : new Request(url, input);
  };

  self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = getUrl(input);
    const response = await nativeFetch(getInput(input), init);
    if (!enabled || !/\.m3u8(?:[?#]|$)/iu.test(url)) return response;

    try {
      const playlist = await response.clone().text();
      const rewritten = rewritePlaylist(playlist);
      if (rewritten === playlist) return response;

      const headers = new Headers(response.headers);
      headers.delete('content-length');
      headers.set('content-type', 'application/vnd.apple.mpegurl');
      return new Response(rewritten, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch {
      return response;
    }
  };

  const startWorker = (): void => {
    if (started) return;
    started = true;
    clearTimeout(startTimer);
    (self as unknown as { importScripts: (url: string) => void }).importScripts(originalWorkerUrl);
    queuedMessages.splice(0).forEach((message) => self.dispatchEvent(new MessageEvent('message', message)));
  };

  const startTimer = setTimeout(startWorker, timeout);

  self.addEventListener('message', (event: MessageEvent): void => {
    const message = event.data as { name?: unknown; enabled?: unknown } | null;

    if (message?.name === messageName && typeof message.enabled === 'boolean') {
      event.stopImmediatePropagation();
      enabled = message.enabled;
      startWorker();
      return;
    }

    if (started) return;
    event.stopImmediatePropagation();
    queuedMessages.push({
      data: event.data,
      origin: event.origin,
      lastEventId: event.lastEventId,
      ports: [...event.ports],
    });
  });
}

function createBridgeUrl(workerUrl: string): string {
  const source = `(${runWorkerBridge.toString()})(${JSON.stringify(workerUrl)}, ${keepHighestQualityVariant.toString()}, ${JSON.stringify(controlMessage)}, ${startupTimeout});`;
  return URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));
}

export function interceptAutoMaxQualityWorkers(windowTarget: Window): QualityController {
  const pageWindow = windowTarget as WorkerWindow;
  const NativeWorker = pageWindow.Worker;
  const workers = new Set<Worker>();
  let enabled: boolean | null = null;

  const ZenXWorker = class extends NativeWorker {
    constructor(scriptUrl: string | URL, options?: WorkerOptions) {
      const absoluteUrl = new URL(String(scriptUrl), windowTarget.location.href).href;

      if (!ivsWorkerPattern.test(absoluteUrl)) {
        super(scriptUrl, options);
        return;
      }

      const bridgeUrl = createBridgeUrl(absoluteUrl);
      super(bridgeUrl, options);
      windowTarget.setTimeout((): void => URL.revokeObjectURL(bridgeUrl));
      workers.add(this);
      this.addEventListener('error', () => workers.delete(this), { once: true });
      if (enabled !== null) this.postMessage({ name: controlMessage, enabled });
    }

    override terminate(): void {
      workers.delete(this);
      super.terminate();
    }
  };

  pageWindow.Worker = ZenXWorker;

  return {
    setEnabled(nextEnabled): void {
      enabled = nextEnabled;
      workers.forEach((worker) => worker.postMessage({ name: controlMessage, enabled }));
    },
  };
}
