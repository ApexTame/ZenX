import { useEffect, useRef, useState } from 'react';
import { findReactComponent, getReactHost, watchReactComponents } from '~/composables/UseReactHook';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import {
  getSidebarPreviewPosition,
  normalizeSidebarPreviewDelay,
  SidebarPreviewAudioSettingId,
  SidebarPreviewDelaySettingId,
} from '~/modules/sidebars/sidebar-stream-preview/sidebarStreamPreview';
import type { SidebarPreviewPosition } from '~/modules/sidebars/sidebar-stream-preview/sidebarStreamPreview';
export interface SidebarChannel {
  slug: string;
  username: string;
  profilePicture: string;
  viewerCount: number;
  showViewCount: boolean;
  title: string;
  sectionName: string;
}

export interface SidebarPreviewSnapshot {
  channel: SidebarChannel;
  audioEnabled: boolean;
  position: SidebarPreviewPosition;
}
export function useSidebarStreamPreview() {
  const [preview, setPreview] = useState<SidebarPreviewSnapshot | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active: { row: HTMLElement; channel: SidebarChannel } | null = null;
    let timer = 0;
    let closeTimer = 0;
    let audioEnabled = readModuleSetting(SidebarPreviewAudioSettingId) === true;
    let delay = normalizeSidebarPreviewDelay(readModuleSetting(SidebarPreviewDelaySettingId));

    const keepOpen = (): void => {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
    };
    const hide = (): void => {
      keepOpen();
      window.clearTimeout(timer);
      timer = 0;
      active = null;
      setPreview(null);
    };
    const scheduleHide = (): void => {
      if (!previewRef.current) {
        hide();
        return;
      }
      keepOpen();
      closeTimer = window.setTimeout(hide, 150);
    };
    const show = (): void => {
      timer = 0;
      if (!active?.row.isConnected) return;
      const { row, channel } = active;
      setPreview({
        channel,
        audioEnabled,
        position: getSidebarPreviewPosition(row.getBoundingClientRect(), window.innerWidth, window.innerHeight),
      });
    };
    const schedule = (): void => {
      keepOpen();
      window.clearTimeout(timer);
      setPreview(null);
      timer = window.setTimeout(show, delay * 1_000);
    };
    const stopRows = watchReactComponents<SidebarChannel, SidebarChannel>({
      identify: (fiber) => {
        const channel = fiber.memoizedProps;
        if (
          typeof fiber.type !== 'function' ||
          !channel?.slug ||
          typeof channel.viewerCount !== 'number' ||
          typeof channel.title !== 'string' ||
          !channel.sectionName
        )
          return null;
        return { key: channel.slug, data: channel };
      },
      hook: (fiber, channel) => {
        const row = getReactHost(fiber);
        if (!row) return (): void => undefined;
        const enter = (): void => {
          keepOpen();
          if (active?.row === row) return;
          const current = findReactComponent<SidebarChannel>(
            (candidate) => candidate === fiber || candidate.alternate === fiber,
          );
          active = { row, channel: current?.memoizedProps ?? channel };
          schedule();
        };
        const leave = (event: PointerEvent | FocusEvent): void => {
          if (event.relatedTarget instanceof Node && row.contains(event.relatedTarget)) return;
          if (active?.row === row) scheduleHide();
        };
        row.addEventListener('pointerenter', enter);
        row.addEventListener('pointerleave', leave);
        row.addEventListener('focusin', enter);
        row.addEventListener('focusout', leave);
        return (): void => {
          row.removeEventListener('pointerenter', enter);
          row.removeEventListener('pointerleave', leave);
          row.removeEventListener('focusin', enter);
          row.removeEventListener('focusout', leave);
          if (active?.row === row) hide();
        };
      },
    });
    const pointerOver = (event: PointerEvent): void => {
      if (event.target instanceof Node && previewRef.current?.contains(event.target)) keepOpen();
    };
    const pointerOut = (event: PointerEvent): void => {
      const card = previewRef.current;
      if (!(event.target instanceof Node) || !card?.contains(event.target)) return;
      if (
        event.relatedTarget instanceof Node &&
        (card.contains(event.relatedTarget) || active?.row.contains(event.relatedTarget))
      )
        return;
      scheduleHide();
    };
    const keydown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') hide();
    };
    const scroll = (event: Event): void => {
      if (
        event.target === document ||
        event.target === window ||
        (active && event.target instanceof Node && event.target.contains(active.row))
      )
        hide();
    };
    document.addEventListener('keydown', keydown);
    document.addEventListener('pointerover', pointerOver);
    document.addEventListener('pointerout', pointerOut);
    window.addEventListener('resize', hide);
    window.addEventListener('scroll', scroll, true);
    const stopAudio = subscribeModuleSetting(SidebarPreviewAudioSettingId, (value) => {
      audioEnabled = value === true;
      if (active && !timer) show();
    });
    const stopDelay = subscribeModuleSetting(SidebarPreviewDelaySettingId, (value) => {
      delay = normalizeSidebarPreviewDelay(value);
      if (timer) schedule();
    });
    return (): void => {
      stopRows();
      stopAudio();
      stopDelay();
      hide();
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('pointerover', pointerOver);
      document.removeEventListener('pointerout', pointerOut);
      window.removeEventListener('resize', hide);
      window.removeEventListener('scroll', scroll, true);
    };
  }, []);
  return { preview, previewRef };
}
