const ScrollMinDurationMs = 280;
const ScrollMaxDurationMs = 420;

function easeOutCubic(progress: number): number {
  return 1 - (1 - progress) ** 3;
}

function getScrollDuration(distance: number): number {
  return Math.min(ScrollMaxDurationMs, Math.max(ScrollMinDurationMs, 240 + Math.abs(distance) * 0.055));
}

export function measureScrollDestination(
  scroller: HTMLDivElement,
  target: HTMLElement | null,
  center: boolean,
): number {
  if (!target) return 0;
  const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);

  // Fall back to the containing section when a module sits inside a skipped content-visibility subtree.
  const measuredTarget =
    center && target.offsetHeight === 0 ? (target.closest<HTMLElement>('.zenx-options-tabs > div') ?? target) : target;
  const offset =
    measuredTarget.offsetParent === scroller.offsetParent
      ? measuredTarget.offsetTop - scroller.offsetTop
      : measuredTarget.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  const rawTop = offset - (center ? (scroller.clientHeight - measuredTarget.offsetHeight) / 2 : 16);
  return Math.min(maxScroll, Math.max(0, rawTop));
}

export interface SettingsScrollController {
  cancel: () => void;
  scrollTo: (
    getScroller: () => HTMLDivElement | null,
    anchorId: string | null,
    options: { center: boolean; immediate: boolean; onFinish: () => void },
  ) => void;
}

export function createSettingsScrollController(): SettingsScrollController {
  let frame = 0;
  let abortListeners: (() => void) | null = null;

  const cancel = (): void => {
    window.cancelAnimationFrame(frame);
    frame = 0;
    abortListeners?.();
    abortListeners = null;
  };

  const scrollTo: SettingsScrollController['scrollTo'] = (getScroller, anchorId, { center, immediate, onFinish }) => {
    cancel();

    const run = (retryMissing = false): void => {
      frame = 0;
      const scroller = getScroller();
      const target = anchorId ? (scroller?.querySelector<HTMLElement>(`#${CSS.escape(anchorId)}`) ?? null) : null;
      if (!scroller || (anchorId && !target)) {
        if (retryMissing && anchorId) frame = window.requestAnimationFrame(() => run());
        else onFinish();
        return;
      }

      const destination = measureScrollDestination(scroller, target, center);
      const startTop = scroller.scrollTop;
      const distance = destination - startTop;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (center) target?.focus({ preventScroll: true });
      const initialFocus = scroller.ownerDocument.activeElement;

      if (reducedMotion || Math.abs(distance) <= 1) {
        scroller.scrollTop = destination;
        onFinish();
        return;
      }

      const duration = getScrollDuration(distance);
      const startedAt = performance.now();
      const abortOnUserInput = (): void => {
        cancel();
        onFinish();
      };
      scroller.addEventListener('wheel', abortOnUserInput, { passive: true, once: true });
      scroller.addEventListener('pointerdown', abortOnUserInput, { passive: true, once: true });
      scroller.addEventListener('touchstart', abortOnUserInput, { passive: true, once: true });
      abortListeners = (): void => {
        scroller.removeEventListener('wheel', abortOnUserInput);
        scroller.removeEventListener('pointerdown', abortOnUserInput);
        scroller.removeEventListener('touchstart', abortOnUserInput);
      };

      const step = (now: number): void => {
        const progress = Math.min(1, (now - startedAt) / duration);
        scroller.scrollTop = startTop + distance * easeOutCubic(progress);
        if (progress < 1) {
          frame = window.requestAnimationFrame(step);
          return;
        }
        const finalDestination = measureScrollDestination(scroller, target, center);
        if (Math.abs(finalDestination - scroller.scrollTop) > 1) scroller.scrollTop = finalDestination;
        if (center && initialFocus !== target && scroller.ownerDocument.activeElement === initialFocus) {
          target?.focus({ preventScroll: true });
        }
        cancel();
        onFinish();
      };
      frame = window.requestAnimationFrame(step);
    };

    if (immediate) run(true);
    else frame = window.requestAnimationFrame(() => run());
  };

  return { cancel, scrollTo };
}
