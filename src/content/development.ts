import type { DevelopmentBuild } from '~/types/development';
import { log } from '~/lib/logger';

function isBuild(value: unknown): value is DevelopmentBuild {
  if (!value || typeof value !== 'object') return false;
  return ['revision', 'scripts', 'styles', 'extension'].every((key) => typeof Reflect.get(value, key) === 'string');
}

function loadStyles(source: string): Promise<void> {
  return new Promise((complete, reject) => {
    const previous = document.getElementById('zenx-dev-styles');
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = source;
    link.addEventListener(
      'load',
      () => {
        previous?.remove();
        link.id = 'zenx-dev-styles';
        complete();
      },
      { once: true },
    );
    link.addEventListener(
      'error',
      () => {
        link.remove();
        reject(new Error('Could not load ZenX development styles.'));
      },
      { once: true },
    );
    document.documentElement.append(link);
  });
}

export async function loadDevelopment(inject: (source: string) => void): Promise<void> {
  const state = { port: null as chrome.runtime.Port | null, timer: 0, closed: false };
  let current: DevelopmentBuild | null = null;
  let pending = Promise.resolve();
  let complete!: () => void;
  let fail!: (error: unknown) => void;
  const initial = new Promise<void>((resolve, reject) => {
    complete = resolve;
    fail = reject;
  });
  const timeout = window.setTimeout(() => fail(new Error('ZenX dev watcher is not ready.')), 3000);
  const apply = (value: unknown): void => {
    pending = pending
      .then(async (): Promise<void> => {
        if (!isBuild(value) || state.closed || value.revision === current?.revision) return;
        const update = value;
        if (!current) {
          await loadStyles(`${chrome.runtime.getURL('assets/style.css')}?dev=${update.styles}`);
          if (state.closed) return;
          inject(`${chrome.runtime.getURL('modules/main.js')}?dev=${update.scripts}`);
          current = update;
          complete();
          return;
        }
        if (update.extension !== current.extension) {
          log.warn('Dev extension files changed. Reload ZenX once to update its manifest or extension bridge.');
        }
        if (update.scripts !== current.scripts) {
          close();
          location.reload();
          return;
        }
        if (update.styles !== current.styles) {
          await loadStyles(`${chrome.runtime.getURL('assets/style.css')}?dev=${update.styles}`);
        }
        current = update;
      })
      .catch((error: unknown) => {
        fail(error);
        log.warn('Dev update failed; keeping the current build.', error);
      });
  };
  const connect = (): void => {
    if (state.closed) return;
    const port = chrome.runtime.connect({ name: 'zenx-development' });
    state.port = port;
    port.onMessage.addListener(apply);
    port.onDisconnect.addListener(() => {
      // Reading lastError prevents a disconnected dev worker from generating an unchecked error.
      void chrome.runtime.lastError;
      if (!state.closed) state.timer = window.setTimeout(connect, 1000);
    });
  };
  const close = (): void => {
    state.closed = true;
    clearTimeout(state.timer);
    state.port?.disconnect();
  };
  connect();
  window.addEventListener('pagehide', close, { once: true });
  window.addEventListener('pageshow', (event): void => {
    if (event.persisted) location.reload();
  });
  try {
    await initial;
  } catch (error) {
    close();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
