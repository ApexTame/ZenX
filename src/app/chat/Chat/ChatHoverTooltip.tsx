import type { RefObject } from 'react';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { TooltipPortal } from '~/UI/Tooltip';
import { getTooltipPosition } from '~/UI/tooltipPosition';
import type { TooltipPlacement, TooltipPosition } from '~/UI/tooltipPosition';

interface ActiveTooltip {
  anchor: HTMLElement;
  text: string;
  placement: TooltipPlacement;
  emoteSrc: string | null;
  emoteProvider: string | null;
  emoteSet: string | null;
}

const TooltipSelector = '[data-zenx-tip]';
const ScrollSuppressMs = 160;

function readTooltip(element: HTMLElement): ActiveTooltip | null {
  const text = element.dataset.zenxTip;
  if (!text) return null;
  const rawPlacement = element.dataset.zenxTipPlacement;
  const placement: TooltipPlacement =
    rawPlacement === 'bottom' || rawPlacement === 'left' || rawPlacement === 'right' ? rawPlacement : 'top';
  return {
    anchor: element,
    text,
    placement,
    emoteSrc: element.dataset.zenxEmoteSrc ?? null,
    emoteProvider: element.dataset.zenxEmoteProvider ?? null,
    emoteSet: element.dataset.zenxEmoteSet ?? null,
  };
}

/** Single delegated tooltip controller for the entire chat feed (replaces per-badge/per-emote Tooltip instances). */
export function ChatHoverTooltip({
  containerRef,
  showEmoteImages,
}: {
  containerRef: RefObject<HTMLElement | null>;
  showEmoteImages: boolean;
}): React.JSX.Element | null {
  const [active, setActive] = useState<ActiveTooltip | null>(null);
  const [position, setPosition] = useState<TooltipPosition>({ top: 0, left: 0, arrowOffset: 0, placement: 'top' });
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const suppressUntilRef = useRef(0);

  const updatePosition = useCallback((tooltip: HTMLDivElement, current: ActiveTooltip): void => {
    if (!current.anchor.isConnected) return;
    setPosition(
      getTooltipPosition(
        current.anchor.getBoundingClientRect(),
        tooltip.getBoundingClientRect(),
        current.placement,
        window.innerWidth,
        window.innerHeight,
      ),
    );
  }, []);

  const setTooltip = useCallback(
    (node: HTMLDivElement | null): void => {
      tooltipRef.current = node;
      if (node && active) updatePosition(node, active);
    },
    [active, updatePosition],
  );

  const showForTarget = useEffectEvent((container: HTMLElement, target: EventTarget | null): void => {
    if (!(target instanceof Element)) return;
    const trigger = target.closest<HTMLElement>(TooltipSelector);
    if (!trigger || !container.contains(trigger)) {
      if (active) setActive(null);
      return;
    }
    if (trigger === active?.anchor) return;
    setActive(readTooltip(trigger));
  });

  const hideIfOutside = useEffectEvent(({ relatedTarget }: PointerEvent | FocusEvent): void => {
    const current = active?.anchor;
    if (!current) return;
    if (relatedTarget instanceof Node && current.contains(relatedTarget)) return;
    setActive(null);
  });

  const hide = useEffectEvent((): void => {
    if (active) setActive(null);
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onPointerOver = (event: PointerEvent): void => {
      if (performance.now() < suppressUntilRef.current) return;
      showForTarget(container, event.target);
    };
    const onScrollOrWheel = (): void => {
      suppressUntilRef.current = performance.now() + ScrollSuppressMs;
      hide();
    };
    const onFocusIn = (event: FocusEvent): void => showForTarget(container, event.target);

    container.addEventListener('pointerover', onPointerOver);
    container.addEventListener('pointerout', hideIfOutside);
    container.addEventListener('pointerleave', hide);
    container.addEventListener('focusin', onFocusIn);
    container.addEventListener('focusout', hideIfOutside);
    container.addEventListener('pointerdown', hide, true);
    container.addEventListener('wheel', onScrollOrWheel, { capture: true, passive: true });
    container.addEventListener('scroll', onScrollOrWheel, { capture: true, passive: true });
    return (): void => {
      container.removeEventListener('pointerover', onPointerOver);
      container.removeEventListener('pointerout', hideIfOutside);
      container.removeEventListener('pointerleave', hide);
      container.removeEventListener('focusin', onFocusIn);
      container.removeEventListener('focusout', hideIfOutside);
      container.removeEventListener('pointerdown', hide, true);
      container.removeEventListener('wheel', onScrollOrWheel, true);
      container.removeEventListener('scroll', onScrollOrWheel, true);
    };
  }, [containerRef]);

  useEffect(() => {
    const container = containerRef.current;
    if (!active || !container) return;
    const dismissDetached = (): void => {
      if (!active.anchor.isConnected || !container.contains(active.anchor)) {
        setActive((current) => (current === active ? null : current));
      }
    };
    const observer = new MutationObserver(dismissDetached);
    observer.observe(container, { childList: true, subtree: active.anchor.parentElement !== container });
    const update = (): void => {
      dismissDetached();
      if (tooltipRef.current) updatePosition(tooltipRef.current, active);
    };
    const frame = requestAnimationFrame(update);
    window.addEventListener('resize', update);
    return (): void => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
    };
  }, [active, containerRef, updatePosition]);

  if (!active) return null;

  return (
    <TooltipPortal variant="chat" position={position} setTooltip={setTooltip}>
      {active.emoteSrc && showEmoteImages ? (
        <div className="zenx-emote-tooltip">
          <img className="zenx-emote-tooltip-preview" src={active.emoteSrc} alt="" />
          <span className="zenx-emote-tooltip-name">{active.text}</span>
          {active.emoteProvider && <span>{active.emoteProvider}</span>}
          {active.emoteSet && <span>{active.emoteSet}</span>}
        </div>
      ) : (
        active.text
      )}
    </TooltipPortal>
  );
}
