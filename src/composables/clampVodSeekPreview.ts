import { parsePlaybackTime } from '~/common/playbackTime';
import { findFiberParent, watchReactHost } from '~/composables/UseReactHook';
import '~/assets/Scss/ui/vod-seek-preview.scss';

const captions = new WeakMap<HTMLElement, { users: number; dispose: () => void }>();

export function clampVodSeekPreview(label: HTMLElement): () => void {
  let caption = captions.get(label);
  if (!caption) {
    const preview = label.parentElement;
    if (!preview) return (): void => {};
    const offset = '--zenx-vod-seek-preview-shift';
    const attribute = 'data-zenx-vod-seek-bound';
    const thumbnail = Array.from(preview.children).find((child) => child instanceof HTMLImageElement);
    const parts = thumbnail ? [label, thumbnail] : [label];
    const limits = new Map<HTMLElement, number>();
    const position = (part: HTMLElement): void => {
      // Kick writes each preview element's inline transform on seek hover.
      const match = /^translateX\((-?[\d.]+)px\)$/.exec(part.style.transform);
      const left = match ? Number(match[1]) : 0;
      const maxLeft = limits.get(part) ?? 0;
      const shift = Math.max(0, Math.min(left, maxLeft)) - left;
      const value = shift ? `${shift}px` : '';
      if (part.style.getPropertyValue(offset) !== value) part.style.setProperty(offset, value);
    };
    const measure = (): void => {
      const width = preview.clientWidth;
      for (const part of parts) limits.set(part, Math.max(0, width - part.offsetWidth));
      parts.forEach(position);
    };
    const resize = new ResizeObserver(measure);
    resize.observe(preview);
    const observer = new MutationObserver(() => parts.forEach(position));
    for (const part of parts) {
      part.setAttribute(attribute, '');
      resize.observe(part);
      observer.observe(part, { attributes: true, attributeFilter: ['style'] });
    }
    measure();
    caption = {
      users: 0,
      dispose: (): void => {
        observer.disconnect();
        resize.disconnect();
        for (const part of parts) {
          part.style.removeProperty(offset);
          part.removeAttribute(attribute);
        }
        captions.delete(label);
      },
    };
    captions.set(label, caption);
  }
  const owner = caption;
  owner.users += 1;
  return (): void => {
    owner.users -= 1;
    if (!owner.users) owner.dispose();
  };
}

export function watchNativeVodSeekLabel(
  video: HTMLVideoElement,
  track: HTMLElement,
  previewClass: string,
  formatSuffix: (seconds: number, trackWidth: number) => string | null,
): { refresh: () => void; stop: () => void } {
  let width = track.clientWidth;
  const updates = new Set<() => void>();
  const refresh = (): void => updates.forEach((run) => run());
  const resize = new ResizeObserver(() => {
    width = track.clientWidth;
    refresh();
  });
  resize.observe(track);

  const stopLabel = watchReactHost(
    (props, fiber) =>
      fiber.type === 'span' &&
      props.role !== 'slider' &&
      Boolean(props.ref) &&
      fiber.stateNode instanceof HTMLElement &&
      track.contains(fiber.stateNode) &&
      Boolean(
        findFiberParent<Record<string, unknown>>(
          fiber.return,
          (parent) =>
            typeof parent.memoizedProps?.durationInMs === 'number' &&
            typeof parent.memoizedProps.handleSeekbarClick === 'function',
          8,
        ),
      ),
    (label) => {
      const unclamp = clampVodSeekPreview(label);
      const preview = label.parentElement;
      preview?.classList.add(previewClass);
      const suffix = label.ownerDocument.createElement('span');

      const sync = (): void => {
        const text = label.firstChild;
        const timestamp = text instanceof Text ? text.data.match(/^\d+:\d{2}(?::\d{2})?/)?.[0] : undefined;
        const seconds = timestamp ? parsePlaybackTime(timestamp) : null;
        const value = seconds !== null ? formatSuffix(seconds, width) : null;
        if (!value) {
          suffix.remove();
          return;
        }
        if (suffix.textContent !== value) suffix.textContent = value;
        if (suffix.parentNode !== label) label.append(suffix);
      };

      // Kick replaces this label's text through its seek-preview ref.
      const observer = new MutationObserver(sync);
      observer.observe(label, { childList: true, characterData: true, subtree: true });
      updates.add(sync);
      sync();

      return (): void => {
        updates.delete(sync);
        observer.disconnect();
        unclamp();
        suffix.remove();
        preview?.classList.remove(previewClass);
      };
    },
    { document: video.ownerDocument, tag: 'span' },
  );

  return {
    refresh,
    stop: (): void => {
      stopLabel();
      resize.disconnect();
    },
  };
}
