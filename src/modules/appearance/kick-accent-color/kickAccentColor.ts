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
    for (const property of computed) {
      if (
        property.startsWith('--') &&
        !property.startsWith('--zenx-') &&
        isDefaultKickGreen(computed.getPropertyValue(property))
      ) {
        variables.add(property);
      }
    }
    render();
  };

  let stopped = false;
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
      if (activeControllers.get(pageDocument) === controller) activeControllers.delete(pageDocument);
      themeObserver.disconnect();
      style.remove();
    },
  };

  synchronizeVariables();
  const themeObserver = new pageWindow.MutationObserver((mutations) => {
    const hasExternalChange = mutations.some(
      (mutation) => mutation.target !== style && !style.contains(mutation.target),
    );
    if (hasExternalChange) synchronizeVariables();
  });
  themeObserver.observe(pageDocument.head ?? pageDocument.documentElement, { childList: true, subtree: true });
  activeControllers.set(pageDocument, controller);

  return stop;
}
