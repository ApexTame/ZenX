import { normalizeHexColor } from '~/common/color';

export const DefaultKickAccentColor = '#53FC18';

const subscriptionButtonSelector = 'button[data-testid="sub-button"]';
const kickBrandVariables = [
  '--color-brand-bg-default',
  '--color-surface-fg-brand',
  '--color-kick-voltGreen-150',
  '--edge-color-brand-bg-default',
  '--edge-color-glass-fg-brand',
  '--edge-color-media-fg-brand',
  '--edge-color-surface-fg-brand',
  '--edge-color-kick-voltGreen-150',
];

interface KickAccentController {
  update: (value: string) => void;
  stop: () => void;
}

const activeControllers = new WeakMap<Document, KickAccentController>();

function isDefaultKickGreen(value: string): boolean {
  const compact = value.toLocaleLowerCase().replace(/\s/gu, '');
  return compact === '#53fc18' || compact === 'rgb(83,252,24)' || compact === 'rgba(83,252,24,1)';
}

export function normalizeKickAccentColor(value: unknown): string {
  return typeof value === 'string' ? (normalizeHexColor(value) ?? DefaultKickAccentColor) : DefaultKickAccentColor;
}

function isExternalStylesheetNode(node: Node, ownStyle: HTMLStyleElement): boolean {
  if (node === ownStyle || !(node instanceof Element)) return false;
  if (node.hasAttribute('data-zenx-style') || node.hasAttribute('data-vite-dev-id')) return false;
  if (node.tagName === 'STYLE') return true;
  if (node.tagName === 'LINK') {
    const rel = node.getAttribute('rel');
    return typeof rel === 'string' && rel.toLowerCase().split(/\s+/u).includes('stylesheet');
  }
  return false;
}

function hasStylesheetMutation(mutations: MutationRecord[], ownStyle: HTMLStyleElement): boolean {
  for (let i = 0; i < mutations.length; i += 1) {
    const mutation = mutations[i]!;
    if (mutation.target === ownStyle || ownStyle.contains(mutation.target)) continue;
    if (
      mutation.target instanceof Element &&
      mutation.target.tagName === 'STYLE' &&
      !mutation.target.hasAttribute('data-zenx-style') &&
      !mutation.target.hasAttribute('data-vite-dev-id')
    ) {
      return true;
    }
    for (const node of mutation.addedNodes) {
      if (isExternalStylesheetNode(node, ownStyle)) return true;
    }
    for (const node of mutation.removedNodes) {
      if (isExternalStylesheetNode(node, ownStyle)) return true;
    }
  }
  return false;
}

export function applyKickAccentColor(pageDocument: Document, value: string): () => void {
  let color = normalizeKickAccentColor(value);
  // Color previews can update the active controller without replacing the module's cleanup.
  const stop = (): void => activeControllers.get(pageDocument)?.stop();
  const activeController = activeControllers.get(pageDocument);
  if (color === DefaultKickAccentColor) {
    activeController?.stop();
    return stop;
  }
  if (activeController) {
    activeController.update(color);
    return stop;
  }

  const pageWindow = pageDocument.defaultView ?? window;
  const variables = new Set(kickBrandVariables);
  const style = pageDocument.createElement('style');
  style.setAttribute('data-zenx-style', 'kick-accent');

  const render = (): void => {
    const declarations = [...variables].map((name) => `${name}:${color}!important`).join(';');
    const css = [
      `:root{${declarations};--zenx-kick-accent-color:${color}!important}`,
      `${subscriptionButtonSelector},${subscriptionButtonSelector}:focus-visible{background-color:var(--zenx-kick-accent-color)!important}`,
      `:not(#zenx-root *):not(zenx-container *)[fill="#53FC18" i]{fill:var(--zenx-kick-accent-color)!important}`,
      `:not(#zenx-root *):not(zenx-container *)[stroke="#53FC18" i]{stroke:var(--zenx-kick-accent-color)!important}`,
    ].join('');
    if (style.textContent !== css) style.textContent = css;
    if (!style.isConnected) (pageDocument.head ?? pageDocument.documentElement).append(style);
  };

  const synchronizeVariables = (): void => {
    const computed = pageWindow.getComputedStyle(pageDocument.documentElement);
    let added = false;
    for (let i = 0; i < computed.length; i += 1) {
      const property = computed[i]!;
      if (
        property.startsWith('--') &&
        !property.startsWith('--zenx-') &&
        !variables.has(property) &&
        isDefaultKickGreen(computed.getPropertyValue(property))
      ) {
        variables.add(property);
        added = true;
      }
    }
    if (added || !style.isConnected) render();
  };

  let stopped = false;
  let syncIdle = 0;
  let syncTimer = 0;

  const cancelPendingSync = (): void => {
    if (syncIdle && typeof pageWindow.cancelIdleCallback === 'function') {
      pageWindow.cancelIdleCallback(syncIdle);
      syncIdle = 0;
    }
    if (syncTimer) {
      pageWindow.clearTimeout(syncTimer);
      syncTimer = 0;
    }
  };

  const scheduleSynchronize = (): void => {
    if (stopped || syncIdle || syncTimer) return;
    const run = (): void => {
      syncIdle = 0;
      syncTimer = 0;
      if (!stopped) synchronizeVariables();
    };
    // Defer custom-property discovery past the current paint so it never forces a pre-paint style recalc.
    if (!pageDocument.hidden && typeof pageWindow.requestIdleCallback === 'function') {
      syncIdle = pageWindow.requestIdleCallback(run, { timeout: 1_000 });
    } else {
      syncTimer = pageWindow.setTimeout(run, 150);
    }
  };

  const controller: KickAccentController = {
    update: (nextValue): void => {
      if (stopped) return;
      const nextColor = normalizeKickAccentColor(nextValue);
      if (nextColor === DefaultKickAccentColor) {
        controller.stop();
        return;
      }
      if (nextColor === color) return;
      color = nextColor;
      render();
    },
    stop: (): void => {
      if (stopped) return;
      stopped = true;
      cancelPendingSync();
      if (activeControllers.get(pageDocument) === controller) activeControllers.delete(pageDocument);
      themeObserver.disconnect();
      style.remove();
    },
  };

  // Apply known Kick brand variables immediately without forcing a synchronous style recalc during startup.
  render();
  scheduleSynchronize();
  const themeObserver = new pageWindow.MutationObserver((mutations) => {
    if (hasStylesheetMutation(mutations, style)) scheduleSynchronize();
  });
  themeObserver.observe(pageDocument.head ?? pageDocument.documentElement, { childList: true, subtree: true });
  activeControllers.set(pageDocument, controller);

  return stop;
}
