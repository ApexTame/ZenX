import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { useSidebarRows } from '~/modules/layout/sidebars/sidebarHosts';
import {
  getSidebarPreviewPosition,
  normalizeSidebarPreviewDelay,
  SidebarPreviewAudioSettingId,
  SidebarPreviewDelaySettingId,
} from '~/modules/layout/sidebars/sidebar-stream-preview/sidebarStreamPreview';

export function useSidebarStreamPreview() {
  const rows = useSidebarRows();
  const audioEnabled = useModuleSetting(SidebarPreviewAudioSettingId) === true;
  const delay = normalizeSidebarPreviewDelay(useModuleSetting(SidebarPreviewDelaySettingId));
  const [activeElement, setActiveElement] = useState<HTMLElement | null>(null);
  const [visibleElement, setVisibleElement] = useState<HTMLElement | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const active = rows.find(({ element, channel }) => element === activeElement && channel.isLive);
  const findRow = useEffectEvent((target: EventTarget | null) =>
    target instanceof Node
      ? rows.find(({ element, channel }) => channel.isLive && element.contains(target))
      : undefined,
  );

  useEffect(() => {
    const element = active?.element;
    if (!element) return;
    const timer = window.setTimeout(() => setVisibleElement(element), delay * 1_000);
    return (): void => window.clearTimeout(timer);
  }, [active?.element, delay]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let closeTimer = 0;
    let hoveredRow: HTMLElement | null = null;
    const keepOpen = (): void => window.clearTimeout(closeTimer);
    const hide = (): void => {
      keepOpen();
      hoveredRow = null;
      setActiveElement(null);
      setVisibleElement(null);
    };
    const overCard = (target: EventTarget | null): boolean =>
      target instanceof Node && previewRef.current?.contains(target) === true;
    const enter = (event: PointerEvent | FocusEvent): void => {
      if (overCard(event.target)) {
        keepOpen();
        return;
      }
      const row = findRow(event.target);
      if (!row) return;
      keepOpen();
      if (hoveredRow === row.element) return;
      hoveredRow = row.element;
      setVisibleElement(null);
      setActiveElement(row.element);
    };
    const leave = (event: PointerEvent | FocusEvent): void => {
      const row = findRow(event.target);
      if (!overCard(event.target) && row?.element !== hoveredRow) return;
      if (overCard(event.relatedTarget) || findRow(event.relatedTarget)?.element === hoveredRow) return;
      if (!previewRef.current) {
        hide();
        return;
      }
      keepOpen();
      closeTimer = window.setTimeout(hide, 150);
    };
    const keydown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') hide();
    };
    const scroll = (event: Event): void => {
      if (
        event.target === document ||
        event.target === window ||
        (hoveredRow && event.target instanceof Node && event.target.contains(hoveredRow))
      )
        hide();
    };

    document.addEventListener('pointerover', enter, { signal });
    document.addEventListener('pointerout', leave, { signal });
    document.addEventListener('focusin', enter, { signal });
    document.addEventListener('focusout', leave, { signal });
    document.addEventListener('keydown', keydown, { signal });
    window.addEventListener('resize', hide, { signal });
    window.addEventListener('scroll', scroll, { signal, capture: true });
    return (): void => {
      controller.abort();
      keepOpen();
    };
  }, []);

  const preview =
    active && active.element === visibleElement
      ? {
          channel: active.channel,
          audioEnabled,
          position: getSidebarPreviewPosition(
            active.element.getBoundingClientRect(),
            window.innerWidth,
            window.innerHeight,
          ),
        }
      : null;
  return { preview, previewRef };
}

export type SidebarPreviewSnapshot = NonNullable<ReturnType<typeof useSidebarStreamPreview>['preview']>;
