const defaultKickAccent = '#53FC18';
const defaultKickAccentRgb = '83, 252, 24';
const subscriptionButtonSelector = 'button[data-testid="sub-button"]';
const kickGreenPattern = /rgba?\(\s*83(?:\s*,\s*|\s+)252(?:\s*,\s*|\s+)24(?:\s*(?:,|\/)\s*([\d.]+%?))?\s*\)/giu;
const kickBrandVariables = [
  '--edge_color_bg_brand_strong',
  '--edge_color_fg_brand_on-glass-neutral_moderate',
  '--edge_color_fg_brand_on-neutral_subtle-overlay',
  '--edge_color_fg_brand_on-subtle',
  '--edge_color_volt-green_150',
  '--neon-color-green-500',
  '--neon-glass-onGlassPositive',
  '--neon-glass-onGlassPrimary',
  '--neon-positive-base',
  '--neon-primary-base',
  '--neon-surface-onSurfacePositive',
  '--neon-surface-onSurfacePrimary',
  '--neon-surfaceOverlay-onOverlayPositive',
  '--neon-surfaceOverlay-onOverlayPrimary',
];
const colorProperties = [
  'accent-color',
  'background-color',
  'border-bottom-color',
  'border-left-color',
  'border-right-color',
  'border-top-color',
  'box-shadow',
  'caret-color',
  'color',
  'column-rule-color',
  'fill',
  'outline-color',
  'stroke',
  'text-decoration-color',
  'text-shadow',
];

interface InlineStyleValue {
  priority: string;
  value: string;
}

type StyleElement = HTMLElement | SVGElement;
type PatchedProperties = Map<string, InlineStyleValue>;

interface KickAccentController {
  update: (value: string) => void;
  stop: () => void;
}

const activeControllers = new WeakMap<Document, KickAccentController>();

function isDefaultKickGreen(value: string): boolean {
  const compact = value.toLocaleLowerCase().replace(/\s/gu, '');
  return compact === '#53fc18' || compact === 'rgb(83,252,24)' || compact === 'rgba(83,252,24,1)';
}

function getRgbChannels(color: string): string {
  const hex = color.slice(1);
  return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16)).join(', ');
}

function replaceKickGreen(value: string): string {
  kickGreenPattern.lastIndex = 0;
  return value.replace(kickGreenPattern, (_match, alpha: string | undefined) =>
    alpha === undefined || Number.parseFloat(alpha) === 1
      ? `var(--zenx-kick-accent-color, ${defaultKickAccent})`
      : `rgba(var(--zenx-kick-accent-rgb, ${defaultKickAccentRgb}), ${alpha})`,
  );
}

function isStyleElement(element: Element): element is StyleElement {
  return element instanceof HTMLElement || element instanceof SVGElement;
}

function shouldSkipElement(element: Element): boolean {
  return (
    element.matches(subscriptionButtonSelector) ||
    element.closest('zenx-container, #zenx-settings-root, [class*="zenx-"]') !== null
  );
}

export function normalizeKickAccentColor(value: unknown): string {
  return typeof value === 'string' && /^#[\da-f]{6}$/iu.test(value.trim())
    ? value.trim().toUpperCase()
    : defaultKickAccent;
}

export function applyKickAccentColor(pageDocument: Document, value: string): () => void {
  const activeController = activeControllers.get(pageDocument);
  if (activeController) {
    activeController.update(value);
    return activeController.stop;
  }

  const pageWindow = pageDocument.defaultView ?? window;
  let color = normalizeKickAccentColor(value);
  const variables = new Set(kickBrandVariables);
  const patches = new Map<StyleElement, PatchedProperties>();
  const shallowPending = new Set<Element>();
  const deepPending = new Set<Element>();
  const style = pageDocument.createElement('style');
  let animationFrame = 0;

  const renderVariables = (): void => {
    const declarations = [...variables].map((name) => `${name}:${color}!important`).join(';');
    const css = `:root{${declarations};--zenx-kick-accent-color:${color}!important;--zenx-kick-accent-rgb:${getRgbChannels(color)}!important}${subscriptionButtonSelector},${subscriptionButtonSelector}:focus-visible{background-color:var(--zenx-kick-accent-color)!important}`;
    if (style.textContent !== css) style.textContent = css;
    if (!style.isConnected) (pageDocument.head ?? pageDocument.documentElement).append(style);
  };
  const synchronizeVariables = (): void => {
    const computed = pageWindow.getComputedStyle(pageDocument.documentElement);

    for (const property of computed) {
      if (property.startsWith('--') && isDefaultKickGreen(computed.getPropertyValue(property))) variables.add(property);
    }

    renderVariables();
  };
  const restoreElement = (element: StyleElement): void => {
    const properties = patches.get(element);
    if (!properties) return;

    for (const [property, original] of properties) {
      if (original.value) element.style.setProperty(property, original.value, original.priority);
      else element.style.removeProperty(property);
    }

    patches.delete(element);
  };
  const patchElement = (element: Element): void => {
    if (!isStyleElement(element)) return;
    restoreElement(element);
    if (shouldSkipElement(element)) return;

    const computed = pageWindow.getComputedStyle(element);
    const properties: PatchedProperties = new Map();

    for (const property of colorProperties) {
      const current = computed.getPropertyValue(property);
      kickGreenPattern.lastIndex = 0;
      if (!kickGreenPattern.test(current)) continue;

      properties.set(property, {
        priority: element.style.getPropertyPriority(property),
        value: element.style.getPropertyValue(property),
      });
      element.style.setProperty(property, replaceKickGreen(current), 'important');
    }

    if (properties.size) patches.set(element, properties);
  };
  const patchTree = (root: Element): void => {
    patchElement(root);
    for (const element of root.querySelectorAll('*')) patchElement(element);
  };
  const flush = (): void => {
    animationFrame = 0;
    const shallowRoots = [...shallowPending];
    const deepRoots = [...deepPending];
    shallowPending.clear();
    deepPending.clear();

    for (const root of shallowRoots) patchElement(root);
    for (const root of deepRoots) patchTree(root);
  };
  const schedule = (element: Element, deep: boolean): void => {
    (deep ? deepPending : shallowPending).add(element);
    if (!animationFrame) animationFrame = pageWindow.requestAnimationFrame(flush);
  };

  let stopped = false;
  const controller: KickAccentController = {
    update: (nextValue): void => {
      if (stopped) return;
      const nextColor = normalizeKickAccentColor(nextValue);
      if (nextColor === color) return;
      color = nextColor;
      renderVariables();
    },
    stop: (): void => {
      if (stopped) return;
      stopped = true;
      if (activeControllers.get(pageDocument) === controller) activeControllers.delete(pageDocument);
      pageObserver.disconnect();
      themeObserver.disconnect();
      shallowPending.clear();
      deepPending.clear();
      if (animationFrame) pageWindow.cancelAnimationFrame(animationFrame);
      for (const element of [...patches.keys()]) restoreElement(element);
      style.remove();
    },
  };

  synchronizeVariables();
  if (pageDocument.body) patchTree(pageDocument.body);

  const pageObserver = new pageWindow.MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes' && mutation.target instanceof Element) {
        schedule(mutation.target, false);
      }

      for (const node of mutation.addedNodes) {
        if (node instanceof Element) schedule(node, true);
      }
    }
  });
  pageObserver.observe(pageDocument.body ?? pageDocument.documentElement, {
    attributeFilter: ['class'],
    attributes: true,
    childList: true,
    subtree: true,
  });

  const themeObserver = new pageWindow.MutationObserver((mutations) => {
    const hasExternalChange = mutations.some(
      (mutation) => mutation.target !== style && !style.contains(mutation.target),
    );
    if (hasExternalChange) synchronizeVariables();
  });
  themeObserver.observe(pageDocument.head ?? pageDocument.documentElement, { childList: true, subtree: true });
  activeControllers.set(pageDocument, controller);

  return controller.stop;
}
