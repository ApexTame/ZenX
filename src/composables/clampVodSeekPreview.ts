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
