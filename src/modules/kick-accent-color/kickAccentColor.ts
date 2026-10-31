import { normalizeHexColor } from '~/common/color';
import { watchReactComponents } from '~/composables/UseReactHook';

const defaultKickAccent = '#53FC18';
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
  applied: string;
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

function replaceKickGreen(value: string): string {
  kickGreenPattern.lastIndex = 0;
  return value.replace(kickGreenPattern, (_match, alpha: string | undefined) => {
    const accent = `var(--zenx-kick-accent-color, ${defaultKickAccent})`;
    if (alpha === undefined || Number.parseFloat(alpha) === 1) return accent;
    const opacity = alpha.endsWith('%') ? alpha : `${Number.parseFloat(alpha) * 100}%`;
    return `color-mix(in srgb, ${accent} ${opacity}, transparent)`;
  });
}

function isStyleElement(element: Element): element is StyleElement {
  return element instanceof HTMLElement || element instanceof SVGElement;
}

function shouldSkipElement(element: Element): boolean {
  return (
    element.matches(subscriptionButtonSelector) ||
    element.closest('zenx-container, zenx-root, [class*="zenx-"]') !== null
  );
}

export function normalizeKickAccentColor(value: unknown): string {
  return typeof value === 'string' ? (normalizeHexColor(value) ?? defaultKickAccent) : defaultKickAccent;
}

export function applyKickAccentColor(pageDocument: Document, value: string): () => void {
  let color = normalizeKickAccentColor(value);
  // Color previews can replace the controller without replacing the module's cleanup.
  const stop = (): void => activeControllers.get(pageDocument)?.stop();
  const activeController = activeControllers.get(pageDocument);
  if (color === defaultKickAccent) {
    activeController?.stop();
    return stop;
  }
  if (activeController) {
    activeController.update(color);
    return stop;
  }

  const pageWindow = pageDocument.defaultView ?? window;
  const variables = new Set(kickBrandVariables);
  const patches = new Map<StyleElement, PatchedProperties>();
  const hosts = new Set<StyleElement>();
  const pending = new Set<StyleElement>();
  const appliedStyles = new WeakMap<StyleElement, string | null>();
  const style = pageDocument.createElement('style');
  let animationFrame = 0;

  const renderVariables = (): void => {
    const declarations = [...variables].map((name) => `${name}:${color}!important`).join(';');
    const css = `:root{${declarations};--zenx-kick-accent-color:${color}!important}${subscriptionButtonSelector},${subscriptionButtonSelector}:focus-visible{background-color:var(--zenx-kick-accent-color)!important}`;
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
      if (
        element.style.getPropertyValue(property) !== original.applied ||
        element.style.getPropertyPriority(property) !== 'important'
      )
        continue;
      if (original.value) element.style.setProperty(property, original.value, original.priority);
      else element.style.removeProperty(property);
    }

    patches.delete(element);
  };
  const flush = (): void => {
    animationFrame = 0;
    const elements = [...pending].filter((element) => hosts.has(element) && element.isConnected);
    pending.clear();
    // Restore, read, then write in batches rather than alternating layout reads and writes per host.
    elements.forEach(restoreElement);
    const changes = elements.map((element) => {
      const properties: PatchedProperties = new Map();
      if (!shouldSkipElement(element)) {
        const computed = pageWindow.getComputedStyle(element);
        for (const property of colorProperties) {
          const inline = element.style.getPropertyValue(property);
          // An inline update can precede its transition's computed color by a frame.
          const current =
            inline && !inline.includes('var(')
              ? isDefaultKickGreen(inline)
                ? 'rgb(83, 252, 24)'
                : inline
              : computed.getPropertyValue(property);
          kickGreenPattern.lastIndex = 0;
          if (!kickGreenPattern.test(current)) continue;
          properties.set(property, {
            applied: replaceKickGreen(current),
            priority: element.style.getPropertyPriority(property),
            value: inline,
          });
        }
      }
      return { element, properties };
    });
    for (const { element, properties } of changes) {
      for (const [property, value] of properties) {
        element.style.setProperty(property, value.applied, 'important');
        value.applied = element.style.getPropertyValue(property);
      }
      if (properties.size) patches.set(element, properties);
      appliedStyles.set(element, element.getAttribute('style'));
    }
  };
  const schedule = (element: StyleElement): void => {
    pending.add(element);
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
      if (animationFrame) pageWindow.cancelAnimationFrame(animationFrame);
      stopHosts();
      pending.clear();
      style.remove();
    },
  };

  synchronizeVariables();
  const pageObserver = new pageWindow.MutationObserver((mutations) => {
    for (const mutation of mutations) {
      const element = mutation.target;
      if (!(element instanceof Element) || !isStyleElement(element) || !hosts.has(element)) continue;
      if (mutation.attributeName === 'style' && appliedStyles.get(element) === element.getAttribute('style')) continue;
      schedule(element);
    }
  });
  pageObserver.observe(pageDocument.body ?? pageDocument.documentElement, {
    attributeFilter: ['class', 'style'],
    attributes: true,
    subtree: true,
  });

  const themeObserver = new pageWindow.MutationObserver((mutations) => {
    const hasExternalChange = mutations.some(
      (mutation) => mutation.target !== style && !style.contains(mutation.target),
    );
    if (hasExternalChange) {
      synchronizeVariables();
      hosts.forEach(schedule);
    }
  });
  themeObserver.observe(pageDocument.head ?? pageDocument.documentElement, { childList: true, subtree: true });
  const stopHosts = watchReactComponents<Record<string, unknown>, StyleElement>({
    document: pageDocument,
    identify: (fiber) =>
      typeof fiber.type === 'string' && fiber.stateNode instanceof Element && isStyleElement(fiber.stateNode)
        ? { key: pageDocument.location.pathname, data: fiber.stateNode }
        : null,
    hook: (_fiber, element) => {
      hosts.add(element);
      schedule(element);
      return (): void => {
        hosts.delete(element);
        pending.delete(element);
        restoreElement(element);
      };
    },
  });
  activeControllers.set(pageDocument, controller);

  return stop;
}
