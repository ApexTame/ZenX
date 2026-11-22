import { keepHighestQualityVariant } from '~/common/hls';
import { replaceResponseBody } from '~/lib/response';
import { controlMessage, runPlayerWorkerBridge } from '~/lib/Kick/playerWorkerBridge';
import type { AdBlockReport, PlayerWorkerSettings } from '~/lib/Kick/playerWorkerBridge';
import { AdRequestDomains, rewriteVodAds } from '~/modules/video/ad-blocker/adBlockerPlaylist';
import { getAdBlockerChannel, readAdBlockerPreferences } from '~/modules/video/ad-blocker/adBlockerState';
import type { AdBlockerPreferences } from '~/modules/video/ad-blocker/adBlockerState';
import { createLiveAdSource } from '~/modules/video/ad-blocker/adBlockerLive';
import { getChannel } from '~/lib/Kick/getChannel';
import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';

export interface KickPlayerWorkerController {
  configureAdBlocker: (preferences: Pick<AdBlockerPreferences, 'live' | 'vod' | 'whitelist'>) => void;
  setAutoMaxQuality: (enabled: boolean) => void;
  subscribeAdBlocks: (listener: (report: AdBlockReport) => void) => () => void;
}

const controllers = new WeakMap<Window, KickPlayerWorkerController>();

function isAdReport(value: unknown): value is AdBlockReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as Partial<AdBlockReport>;
  return (
    report.name === controlMessage &&
    (report.kind === 'vod' || report.kind === 'live') &&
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

export function getKickPlayerWorkerController(page: Window): KickPlayerWorkerController {
  const existing = controllers.get(page);
  if (existing) return existing;
  const host = page as Window & { Worker: typeof Worker };
  const NativeWorker = host.Worker;
  const preferences = readAdBlockerPreferences(page);
  const workers = new Set<PlayerWorker>();
  const listeners = new Set<(report: AdBlockReport) => void>();
  const settings: PlayerWorkerSettings = {
    autoMaxQuality: false,
    blockLiveAds: preferences.live,
    blockVodAds: preferences.vod,
    liveChannel: '',
    whitelist: preferences.whitelist,
    channel: '',
  };
  const snapshot = (): PlayerWorkerSettings => ({
    ...settings,
    whitelist: [...settings.whitelist],
    channel: getAdBlockerChannel(page),
    liveChannel:
      getKickRoute(page.location.pathname, page.location.search, page.location.hostname).kind === 'channel'
        ? getAdBlockerChannel(page)
        : '',
  });

  class PlayerWorker extends NativeWorker {
    private active = false;
    private configuration = '';

    constructor(source: string | URL, options?: WorkerOptions) {
      const entry = new URL(String(source), page.location.href).href;
      if (!/(?:amazon[-.]ivs|ivs[^/]*worker|worker[^/]*ivs)/iu.test(entry)) {
        super(source, options);
        return;
      }
      const initial = snapshot();
      const bootstrap = `(${runPlayerWorkerBridge.toString()})(${[
        JSON.stringify(entry),
        JSON.stringify(initial),
        JSON.stringify(controlMessage),
        JSON.stringify(AdRequestDomains),
        rewriteVodAds.toString(),
        keepHighestQualityVariant.toString(),
        replaceResponseBody.toString(),
        createLiveAdSource.toString(),
        getChannel.toString(),
        options?.type === 'module' ? '(url) => import(url)' : '(url) => importScripts(url)',
      ].join(',')});`;
      const objectUrl = URL.createObjectURL(new Blob([bootstrap], { type: 'text/javascript' }));
      try {
        super(objectUrl, options);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
      this.active = true;
      this.configuration = JSON.stringify(initial);
      workers.add(this);
      this.addEventListener('message', this.receive);
      this.addEventListener('error', this.release, { once: true });
    }

    synchronize(): void {
      if (!this.active) return;
      const next = snapshot();
      const configuration = JSON.stringify(next);
      if (this.configuration === configuration) return;
      this.configuration = configuration;
      try {
        this.postMessage({ name: controlMessage, settings: next });
      } catch {
        this.terminate();
      }
    }

    private readonly receive = (event: MessageEvent<unknown>): void => {
      const message = event.data as { name?: string } | null;
      if (!message || message.name !== controlMessage) return;
      event.stopImmediatePropagation();
      if (
        this.active &&
        isAdReport(message) &&
        (message.kind === 'vod' ? settings.blockVodAds : settings.blockLiveAds) &&
        !settings.whitelist.includes(message.channel)
      )
        listeners.forEach((listener) => listener(message));
    };

    private readonly release = (): void => {
      this.active = false;
      workers.delete(this);
      this.removeEventListener('message', this.receive);
      this.removeEventListener('error', this.release);
    };

    override terminate(): void {
      this.release();
      super.terminate();
    }
  }
  host.Worker = PlayerWorker;
  const synchronize = (): void => workers.forEach((worker) => worker.synchronize());
  const controller: KickPlayerWorkerController = {
    configureAdBlocker: (preferences) => {
      settings.blockLiveAds = preferences.live;
      settings.blockVodAds = preferences.vod;
      settings.whitelist = [...preferences.whitelist];
      synchronize();
    },
    setAutoMaxQuality: (enabled) => {
      settings.autoMaxQuality = enabled;
      synchronize();
    },
    subscribeAdBlocks: (listener) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
  watchReactComponents<Record<string, unknown>, null>({
    document: page.document,
    identify: (fiber) =>
      fiber.type === 'video' && fiber.memoizedProps?.id === 'video-player'
        ? { key: `${page.location.pathname}${page.location.search}`, data: null }
        : null,
    hook: () => {
      synchronize();
      return (): void => {};
    },
  });
  controllers.set(page, controller);
  return controller;
}
