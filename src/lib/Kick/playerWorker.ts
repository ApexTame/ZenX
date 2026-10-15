import { keepHighestQualityVariant } from '~/common/hls';
import { readAdBlockerState } from '~/common/adBlockerState';
import { getChannel } from '~/lib/Kick/getChannel';
import { replaceResponseBody } from '~/lib/response';
import { controlMessage, runPlayerWorkerBridge } from '~/lib/Kick/playerWorkerBridge';
import { rewriteAdPlaylist } from '~/modules/ad-blocker/adBlockerPlaylist';
import { AdRequestDomains } from '~/modules/ad-blocker/adBlockerConfig';
import type { AdBlockReport, ChannelPlaybackMessage, PlayerWorkerSettings } from '~/lib/Kick/playerWorkerBridge';

export interface KickPlayerWorkerController {
  setAdBlockEnabled: (enabled: boolean) => void;
  setAdBreakEnabled: (enabled: boolean) => void;
  setAutoMaxQuality: (enabled: boolean) => void;
  subscribeAdBlocks: (listener: (report: AdBlockReport) => void) => () => void;
}

const instances = new WeakMap<Window, KickPlayerWorkerController>();

function isBlockReport(value: unknown): value is AdBlockReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as Partial<AdBlockReport>;
  return (
    report.name === controlMessage &&
    report.adBlock === 'stitched-segments' &&
    typeof report.source === 'string' &&
    report.source.length > 0 &&
    report.source.length <= 253 &&
    typeof report.channel === 'string' &&
    report.channel.length <= 100 &&
    Array.isArray(report.segments) &&
    report.segments.length > 0 &&
    report.segments.length <= 4096 &&
    report.segments.every(
      (segment) =>
        segment &&
        typeof segment.id === 'string' &&
        segment.id.length > 0 &&
        segment.id.length <= 2048 &&
        !/[?#]/u.test(segment.id) &&
        Number.isFinite(segment.duration) &&
        segment.duration > 0 &&
        segment.duration <= 600,
    )
  );
}

export function getKickPlayerWorkerController(target: Window): KickPlayerWorkerController {
  const saved = instances.get(target);
  if (saved) return saved;
  const host = target as Window & { Worker: typeof Worker };
  const OriginalWorker = host.Worker;
  const players = new Set<PlayerWorker>();
  const subscribers = new Set<(report: AdBlockReport) => void>();
  const settings: PlayerWorkerSettings = {
    blockAds: false,
    blockAdBreaks: false,
    autoMaxQuality: false,
    channel: '',
  };
  try {
    settings.blockAds = readAdBlockerState(target.localStorage);
  } catch {
    // The window may deny access to site storage before getItem can be called.
  }
  const snapshot = (): PlayerWorkerSettings => ({
    ...settings,
    channel: target.location.pathname.split('/').find(Boolean)?.toLowerCase() ?? '',
  });
  class PlayerWorker extends OriginalWorker {
    private readonly requests = new Map<number, AbortController>();
    private active = false;
    private configuration = '';

    constructor(source: string | URL, options?: WorkerOptions) {
      const entry = new URL(String(source), target.location.href).href;
      if (!/(?:amazon[-.]ivs|ivs[^/]*worker|worker[^/]*ivs)/iu.test(entry)) {
        super(source, options);
        return;
      }
      const bootstrap = `(${runPlayerWorkerBridge.toString()})(${[
        JSON.stringify(entry),
        JSON.stringify(snapshot()),
        JSON.stringify(controlMessage),
        JSON.stringify(AdRequestDomains),
        rewriteAdPlaylist.toString(),
        keepHighestQualityVariant.toString(),
        replaceResponseBody.toString(),
        options?.type === 'module' ? '(url) => import(url)' : '(url) => importScripts(url)',
      ].join(',')});`;
      const objectUrl = URL.createObjectURL(new Blob([bootstrap], { type: 'text/javascript' }));
      try {
        super(objectUrl, options);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
      this.active = true;
      this.configuration = JSON.stringify(snapshot());
      players.add(this);
      this.addEventListener('message', this.handleMessage);
      this.addEventListener('error', this.release, { once: true });
    }

    synchronize(): void {
      if (!this.active) return;
      const next = snapshot();
      const configuration = JSON.stringify(next);
      if (configuration === this.configuration) return;
      this.configuration = configuration;
      this.requests.forEach((request) => request.abort());
      this.requests.clear();
      try {
        this.postMessage({ name: controlMessage, settings: next });
      } catch {
        this.terminate();
      }
    }

    private readonly handleMessage = (event: MessageEvent<unknown>): void => {
      const message = event.data as Partial<ChannelPlaybackMessage> | null;
      if (!message || typeof message !== 'object' || message.name !== controlMessage) return;
      event.stopImmediatePropagation();
      if (isBlockReport(message)) {
        if (settings.blockAds && this.active) subscribers.forEach((listener) => listener(message));
        return;
      }
      if (
        message.type !== 'channel-playback-request' ||
        !Number.isSafeInteger(message.requestId) ||
        typeof message.channel !== 'string' ||
        !/^[a-z0-9_-]{1,100}$/iu.test(message.channel)
      )
        return;
      void this.resolveSource(message as ChannelPlaybackMessage);
    };

    private async resolveSource(message: ChannelPlaybackMessage): Promise<void> {
      this.requests.get(message.requestId)?.abort();
      const controller = new AbortController();
      const deadline = target.setTimeout(() => controller.abort(), 2000);
      this.requests.set(message.requestId, controller);
      try {
        const channel = await getChannel(message.channel, controller.signal, 'no-store');
        const playbackUrl = typeof channel.playback_url === 'string' ? channel.playback_url : null;
        if (this.active && !controller.signal.aborted)
          this.postMessage({ ...message, type: 'channel-playback-response', playbackUrl });
      } catch {
        if (this.active && !controller.signal.aborted)
          this.postMessage({ ...message, type: 'channel-playback-response', playbackUrl: null });
      } finally {
        target.clearTimeout(deadline);
        if (this.requests.get(message.requestId) === controller) this.requests.delete(message.requestId);
      }
    }

    private readonly release = (): void => {
      this.active = false;
      players.delete(this);
      this.removeEventListener('message', this.handleMessage);
      this.removeEventListener('error', this.release);
      this.requests.forEach((request) => request.abort());
      this.requests.clear();
    };

    override terminate(): void {
      this.release();
      super.terminate();
    }
  }
  host.Worker = PlayerWorker;
  const update = (key: 'blockAds' | 'blockAdBreaks' | 'autoMaxQuality', enabled: boolean): void => {
    settings[key] = enabled;
    players.forEach((player) => player.synchronize());
  };
  const controller: KickPlayerWorkerController = {
    setAdBlockEnabled: (enabled) => update('blockAds', enabled),
    setAdBreakEnabled: (enabled) => update('blockAdBreaks', enabled),
    setAutoMaxQuality: (enabled) => update('autoMaxQuality', enabled),
    subscribeAdBlocks: (listener) => {
      subscribers.add(listener);
      return () => {
        subscribers.delete(listener);
      };
    },
  };
  instances.set(target, controller);
  return controller;
}
