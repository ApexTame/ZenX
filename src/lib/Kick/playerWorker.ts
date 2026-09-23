import { keepHighestQualityVariant } from '~/common/hls';

const ivsWorkerPattern = /(?:amazon[-.]ivs|ivs[^/]*worker|worker[^/]*ivs)/iu;
const controlMessage = '__zenx_player_worker__';
const startupTimeout = 1500;

interface PlayerWorkerSettings {
  autoMaxQuality: boolean;
}

export interface KickPlayerWorkerController {
  setAutoMaxQuality: (enabled: boolean) => void;
}

interface WorkerWindow extends Window {
  Worker: typeof Worker;
}

function runPlayerWorkerBridge(
  originalWorkerUrl: string,
  rewriteQuality: (playlist: string) => string,
  initialSettings: PlayerWorkerSettings,
  messageName: string,
  timeout: number,
): void {
  const workerOrigin = new URL(originalWorkerUrl).origin;
  const nativeFetch = self.fetch.bind(self);
  const queuedMessages: MessageEventInit[] = [];
  let settings = initialSettings;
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
  const makePlaylistResponse = (response: Response, playlist: string): Response => {
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.set('content-type', 'application/vnd.apple.mpegurl');
    return new Response(playlist, { status: response.status, statusText: response.statusText, headers });
  };
  self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = getUrl(input);
    const response = await nativeFetch(getInput(input), init);
    if (!/\.m3u8(?:[?#]|$)/iu.test(url)) return response;

    try {
      const original = await response.clone().text();
      const playlist = settings.autoMaxQuality ? rewriteQuality(original) : original;
      return playlist === original ? response : makePlaylistResponse(response, playlist);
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
    const message = event.data as { name?: unknown; settings?: PlayerWorkerSettings } | null;
    if (message?.name === messageName && message.settings) {
      event.stopImmediatePropagation();
      settings = message.settings;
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

function createBridgeUrl(workerUrl: string, settings: PlayerWorkerSettings): string {
  const source = `(${runPlayerWorkerBridge.toString()})(${JSON.stringify(workerUrl)}, ${keepHighestQualityVariant.toString()}, ${JSON.stringify(settings)}, ${JSON.stringify(controlMessage)}, ${startupTimeout});`;
  return URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));
}

const controllers = new WeakMap<Window, KickPlayerWorkerController>();

export function getKickPlayerWorkerController(windowTarget: Window): KickPlayerWorkerController {
  const existing = controllers.get(windowTarget);
  if (existing) return existing;

  const pageWindow = windowTarget as WorkerWindow;
  const NativeWorker = pageWindow.Worker;
  const workers = new Set<Worker>();
  const settings: PlayerWorkerSettings = {
    autoMaxQuality: false,
  };

  const synchronize = (): void => {
    workers.forEach((worker) => worker.postMessage({ name: controlMessage, settings: { ...settings } }));
  };

  const ZenXWorker = class extends NativeWorker {
    constructor(scriptUrl: string | URL, options?: WorkerOptions) {
      const absoluteUrl = new URL(String(scriptUrl), windowTarget.location.href).href;
      if (!ivsWorkerPattern.test(absoluteUrl)) {
        super(scriptUrl, options);
        return;
      }

      const bridgeUrl = createBridgeUrl(absoluteUrl, { ...settings });
      super(bridgeUrl, options);
      windowTarget.setTimeout((): void => URL.revokeObjectURL(bridgeUrl));
      workers.add(this);
      this.addEventListener('error', () => workers.delete(this), { once: true });
      this.postMessage({ name: controlMessage, settings: { ...settings } });
    }

    override terminate(): void {
      workers.delete(this);
      super.terminate();
    }
  };

  pageWindow.Worker = ZenXWorker;
  const controller: KickPlayerWorkerController = {
    setAutoMaxQuality(enabled): void {
      settings.autoMaxQuality = enabled;
      synchronize();
    },
  };
  controllers.set(windowTarget, controller);
  return controller;
}
