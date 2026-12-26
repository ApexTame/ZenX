import { keepHighestQualityVariant } from '~/common/hls';
import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { getChannel } from '~/lib/Kick/getChannel';
import { controlMessage, runPlayerWorkerBridge } from '~/lib/Kick/playerWorkerBridge';
import type { AdBlockReport, PlayerWorkerSettings } from '~/lib/Kick/playerWorkerBridge';
import { replaceResponseBody } from '~/lib/response';
import { createLiveAdSource } from '~/modules/video/ad-blocker/core/liveSource';
import { rewriteVodAds } from '~/modules/video/ad-blocker/core/playlist';
import { getCurrentChannelSlug, readCachedPreferences } from '~/modules/video/ad-blocker/core/preferences';
import { AdRequestDomains } from '~/modules/video/ad-blocker/core/types';
import type { AdBlockerPreferences } from '~/modules/video/ad-blocker/core/types';

export interface KickPlayerWorkerController {
  configureAdBlocker: (preferences: Pick<AdBlockerPreferences, 'live' | 'vod' | 'whitelist'>) => void;
  setAutoMaxQuality: (enabled: boolean) => void;
  subscribeAdBlocks: (listener: (report: AdBlockReport) => void) => () => void;
}

const controllers = new WeakMap<Window, KickPlayerWorkerController>();
const IvsWorkerUrlPattern = /(?:amazon[-.]ivs|ivs[^/]*worker|worker[^/]*ivs)/iu;

function isValidAdReport(value: unknown): value is AdBlockReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as Partial<AdBlockReport>;

  return (
    report.name === controlMessage &&
    (report.kind === 'vod' || report.kind === 'live') &&
    typeof report.channel === 'string' &&
    report.channel.length <= 100 &&
    typeof report.path === 'string' &&
    report.path.startsWith('/') &&
    report.path.length <= 2_048 &&
    !/[?#]/u.test(report.path) &&
    Array.isArray(report.segments) &&
    report.segments.length > 0 &&
    report.segments.length <= 4_096 &&
    report.segments.every(
      (segment) =>
        segment &&
        typeof segment.id === 'string' &&
        segment.id.length > 0 &&
        segment.id.length <= 2_048 &&
        !/[?#]/u.test(segment.id) &&
        (segment.preroll === undefined || typeof segment.preroll === 'boolean') &&
        Number.isFinite(segment.duration) &&
        segment.duration > 0 &&
        segment.duration <= 600,
    )
  );
}

function buildWorkerBootstrap(entry: string, initial: PlayerWorkerSettings, isModule: boolean): string {
  const loader = isModule ? '(url) => import(url)' : '(url) => importScripts(url)';
  const args = [
    JSON.stringify(entry),
    JSON.stringify(initial),
    JSON.stringify(controlMessage),
    JSON.stringify(AdRequestDomains),
    rewriteVodAds.toString(),
    keepHighestQualityVariant.toString(),
    replaceResponseBody.toString(),
    createLiveAdSource.toString(),
    getChannel.toString(),
    loader,
  ];
  return `(${runPlayerWorkerBridge.toString()})(${args.join(',')});`;
}

export function getKickPlayerWorkerController(page: Window): KickPlayerWorkerController {
  const existing = controllers.get(page);
  if (existing) return existing;

  const host = page as Window & { Worker: typeof Worker };
  const NativeWorker = host.Worker;
  const cached = readCachedPreferences(page);
  const workers = new Set<PlayerWorker>();
  const reportListeners = new Set<(report: AdBlockReport) => void>();

  const settings: PlayerWorkerSettings = {
    autoMaxQuality: false,
    blockLiveAds: cached.live,
    blockVodAds: cached.vod,
    liveChannel: '',
    whitelist: cached.whitelist,
    channel: '',
    path: '',
  };

  const buildSnapshot = (): PlayerWorkerSettings => {
    const route = getKickRoute(page.location.pathname, page.location.search, page.location.hostname);
    const channel = getCurrentChannelSlug(page);
    return {
      ...settings,
      whitelist: [...settings.whitelist],
      channel,
      path: page.location.pathname,
      liveChannel: route.kind === 'channel' ? channel : '',
    };
  };

  class PlayerWorker extends NativeWorker {
    private active = false;
    private lastConfiguration = '';

    constructor(source: string | URL, options?: WorkerOptions) {
      const entry = new URL(String(source), page.location.href).href;
      if (!IvsWorkerUrlPattern.test(entry)) {
        super(source, options);
        return;
      }

      const initial = buildSnapshot();
      const bootstrap = buildWorkerBootstrap(entry, initial, options?.type === 'module');
      const objectUrl = URL.createObjectURL(new Blob([bootstrap], { type: 'text/javascript' }));

      try {
        super(objectUrl, options);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }

      this.active = true;
      this.lastConfiguration = JSON.stringify(initial);
      workers.add(this);
      this.addEventListener('message', this.handleMessage);
      this.addEventListener('error', this.release, { once: true });
    }

    synchronize(): void {
      if (!this.active) return;
      const next = buildSnapshot();
      const serialized = JSON.stringify(next);
      if (this.lastConfiguration === serialized) return;

      this.lastConfiguration = serialized;
      try {
        this.postMessage({ name: controlMessage, settings: next });
      } catch {
        this.terminate();
      }
    }

    private readonly handleMessage = (event: MessageEvent<unknown>): void => {
      const message = event.data as { name?: string; ready?: boolean } | null;
      if (!message || message.name !== controlMessage) return;
      event.stopImmediatePropagation();

      if (message.ready === true) {
        // Once IVS has loaded, uncaught callback errors need not terminate the worker.
        this.removeEventListener('error', this.release);
        return;
      }
      if (!this.active || !isValidAdReport(message)) return;
      const enabled = message.kind === 'vod' ? settings.blockVodAds : settings.blockLiveAds;
      if (!enabled || settings.whitelist.includes(message.channel)) return;

      reportListeners.forEach((listener) => listener(message));
    };

    private readonly release = (): void => {
      this.active = false;
      workers.delete(this);
      this.removeEventListener('message', this.handleMessage);
      this.removeEventListener('error', this.release);
    };

    override terminate(): void {
      this.release();
      super.terminate();
    }
  }

  host.Worker = PlayerWorker;
  const synchronizeAll = (): void => workers.forEach((worker) => worker.synchronize());

  const controller: KickPlayerWorkerController = {
    configureAdBlocker: (preferences) => {
      settings.blockLiveAds = preferences.live;
      settings.blockVodAds = preferences.vod;
      settings.whitelist = [...preferences.whitelist];
      synchronizeAll();
    },
    setAutoMaxQuality: (enabled) => {
      settings.autoMaxQuality = enabled;
      synchronizeAll();
    },
    subscribeAdBlocks: (listener) => {
      reportListeners.add(listener);
      return (): void => {
        reportListeners.delete(listener);
      };
    },
  };

  watchReactComponents<Record<string, unknown>, null>({
    document: page.document,
    filter: 'host',
    hostId: 'video-player',
    identify: (fiber) =>
      fiber.type === 'video' && fiber.memoizedProps?.id === 'video-player'
        ? { key: `${page.location.pathname}${page.location.search}`, data: null }
        : null,
    hook: () => {
      synchronizeAll();
      return (): void => undefined;
    },
  });

  controllers.set(page, controller);
  return controller;
}
