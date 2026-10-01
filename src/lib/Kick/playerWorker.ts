import { keepHighestQualityVariant } from '~/common/hls';
import { readAdBlockerState } from '~/common/adBlockerState';
import { getChannel } from '~/lib/Kick/getChannel';
import { log } from '~/lib/logger';
import { controlMessage, runPlayerWorkerBridge } from '~/lib/Kick/playerWorkerBridge';
import type { AdBlockReport, ChannelPlaybackMessage, PlayerWorkerSettings } from '~/lib/Kick/playerWorkerBridge';

const ivsWorkerPattern = /(?:amazon[-.]ivs|ivs[^/]*worker|worker[^/]*ivs)/iu;
const startupTimeout = 1500;
const workersWithAdBlockLog = new WeakSet<EventTarget>();

export interface KickPlayerWorkerController {
  setAdBlockEnabled: (enabled: boolean) => void;
  setAdBreakEnabled: (enabled: boolean) => void;
  setAutoMaxQuality: (enabled: boolean) => void;
}

interface WorkerWindow extends Window {
  Worker: typeof Worker;
}

function createBridgeUrl(workerUrl: string, settings: PlayerWorkerSettings): string {
  const source = `(${runPlayerWorkerBridge.toString()})(${JSON.stringify(workerUrl)}, ${keepHighestQualityVariant.toString()}, ${JSON.stringify(settings)}, ${JSON.stringify(controlMessage)}, ${startupTimeout});`;
  return URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));
}

const controllers = new WeakMap<Window, KickPlayerWorkerController>();

function logAdBlockReport(event: MessageEvent<AdBlockReport | null>): void {
  const report = event.data;
  if (report?.name !== controlMessage || !report.adBlock) return;
  event.stopImmediatePropagation();
  const worker = event.currentTarget;
  if (worker && !workersWithAdBlockLog.has(worker)) {
    workersWithAdBlockLog.add(worker);
    log.info('AdBlocker started blocking video ads', { source: report.source, method: report.adBlock });
  }
}

export function getKickPlayerWorkerController(windowTarget: Window): KickPlayerWorkerController {
  const existing = controllers.get(windowTarget);
  if (existing) return existing;

  const pageWindow = windowTarget as WorkerWindow;
  const NativeWorker = pageWindow.Worker;
  const workers = new Set<Worker>();
  const channelRequests = new Map<string, Promise<string | null>>();
  const settings: PlayerWorkerSettings = {
    autoMaxQuality: false,
    blockAds: readAdBlockerState(windowTarget.localStorage),
    blockAdBreaks: false,
    channel: '',
  };

  const updateChannel = (): void => {
    settings.channel = windowTarget.location.pathname.split('/').filter(Boolean)[0] ?? '';
  };
  const synchronize = (): void => {
    updateChannel();
    workers.forEach((worker) => worker.postMessage({ name: controlMessage, settings: { ...settings } }));
  };

  const getPlaybackUrl = (channel: string): Promise<string | null> => {
    const pending = channelRequests.get(channel);
    if (pending) return pending;

    const controller = new AbortController();
    const timeout = windowTarget.setTimeout(() => controller.abort(), 4_000);
    const request = getChannel(channel, controller.signal, 'no-store')
      .then((data) => (typeof data.playback_url === 'string' ? data.playback_url : null))
      .catch(() => null)
      .finally(() => {
        windowTarget.clearTimeout(timeout);
        channelRequests.delete(channel);
      });
    channelRequests.set(channel, request);
    return request;
  };

  const ZenXWorker = class extends NativeWorker {
    private readonly onChannelPlaybackRequest = (event: MessageEvent<ChannelPlaybackMessage>): void => {
      const message = event.data;
      if (message?.name !== controlMessage || message.type !== 'channel-playback-request') return;
      event.stopImmediatePropagation();
      void getPlaybackUrl(message.channel).then((playbackUrl) => {
        try {
          this.postMessage({
            name: controlMessage,
            type: 'channel-playback-response',
            channel: message.channel,
            playbackUrl,
          });
        } catch {
          // The worker may have closed while the channel request was in flight.
        }
      });
    };

    constructor(scriptUrl: string | URL, options?: WorkerOptions) {
      const absoluteUrl = new URL(String(scriptUrl), windowTarget.location.href).href;
      if (!ivsWorkerPattern.test(absoluteUrl)) {
        super(scriptUrl, options);
        return;
      }

      updateChannel();
      const bridgeUrl = createBridgeUrl(absoluteUrl, { ...settings });
      super(bridgeUrl, options);
      windowTarget.setTimeout((): void => URL.revokeObjectURL(bridgeUrl));
      workers.add(this);
      this.addEventListener('message', logAdBlockReport);
      this.addEventListener('message', this.onChannelPlaybackRequest);
      this.addEventListener('error', () => workers.delete(this), { once: true });
      this.postMessage({ name: controlMessage, settings: { ...settings } });
    }

    override terminate(): void {
      this.removeEventListener('message', logAdBlockReport);
      this.removeEventListener('message', this.onChannelPlaybackRequest);
      workers.delete(this);
      super.terminate();
    }
  };

  pageWindow.Worker = ZenXWorker;
  const controller: KickPlayerWorkerController = {
    setAdBlockEnabled(enabled): void {
      settings.blockAds = enabled;
      synchronize();
    },
    setAutoMaxQuality(enabled): void {
      settings.autoMaxQuality = enabled;
      synchronize();
    },
    setAdBreakEnabled(enabled): void {
      settings.blockAdBreaks = enabled;
      synchronize();
    },
  };
  controllers.set(windowTarget, controller);
  return controller;
}
