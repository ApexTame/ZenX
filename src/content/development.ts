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
  const extensionUrl = chrome.runtime.getURL('/');
  const state = { port: null as chrome.runtime.Port | null, timer: 0, closed: false };
  let current: DevelopmentBuild | null = null;
  let pending = Promise.resolve();
  let complete!: () => void;
  let fail!: (error: unknown) => void;
  const initial = new Promise<void>((resolve, reject) => {
    complete = resolve;
    fail = reject;
  });
  const loadBundled = (): Promise<void> =>
    fetch(`${extensionUrl}assets/development.json`, { cache: 'no-store' }).then(async (response): Promise<void> => {
      if (!response.ok) throw new Error('Could not read ZenX development build details.');
      const build: unknown = await response.json();
      if (!isBuild(build)) throw new Error('Invalid ZenX development build details.');
      if (state.closed || current) return;
      apply(build);
    });
  const timeout = window.setTimeout(() => void loadBundled().catch(fail), 3000);
  const apply = (value: unknown): void => {
    pending = pending
      .then(async (): Promise<void> => {
        if (!isBuild(value) || state.closed || !chrome.runtime.id || value.revision === current?.revision) return;
        const update = value;
        if (!current) {
          const styles = loadStyles(`${extensionUrl}assets/style.css?dev=${update.styles}`);
          inject(`${extensionUrl}modules/main.js?dev=${update.scripts}`);
          current = update;
          await styles.catch((error: unknown) => {
            log.warn('Could not refresh development styles; keeping the bundled stylesheet.', error);
          });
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
          await loadStyles(`${extensionUrl}assets/style.css?dev=${update.styles}`);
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
    if (!chrome.runtime.id) {
      close();
      complete();
      return;
    }
    try {
      const port = chrome.runtime.connect({ name: 'zenx-development' });
      state.port = port;
      port.onMessage.addListener(apply);
      port.onDisconnect.addListener(() => {
        state.port = null;
        if (!chrome.runtime.id) {
          close();
          complete();
          return;
        }
        // Reading lastError prevents a disconnected dev worker from generating an unchecked error.
        void chrome.runtime.lastError;
        if (!state.closed) state.timer = window.setTimeout(connect, 1000);
      });
    } catch (error) {
      close();
      fail(error);
    }
  };
  const close = (): void => {
    state.closed = true;
    clearTimeout(timeout);
    clearTimeout(state.timer);
    // Invalidated ports are already closed and throw if disconnected again.
    if (chrome.runtime.id) state.port?.disconnect();
    state.port = null;
  };
  // Load the installed build immediately; watcher connections only deliver updates.
  void loadBundled().catch(() => undefined);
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
