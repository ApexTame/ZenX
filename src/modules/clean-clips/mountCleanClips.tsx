import { createRoot } from 'react-dom/client';
import CleanClipDownload from './CleanClipDownload';

export function mountCleanClips(): () => void {
  let activeDialog: HTMLElement | null = null;
  let cleanup: (() => void) | null = null;
  let frame = 0;

  const close = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    cleanup?.();
    cleanup = null;
    activeDialog = null;
  };

  const mount = (): boolean => {
    if (activeDialog?.isConnected) return true;
    close();
    for (const dialog of document.querySelectorAll<HTMLElement>('[role="dialog"]')) {
      const watermark = Array.from(dialog.querySelectorAll('label')).find(
        (label) => label.textContent === 'Show KICK watermark',
      );
      const controls = watermark?.parentElement?.parentElement;
      const button = dialog.querySelector<HTMLButtonElement>('button[type="submit"]');
      const actions = button?.parentElement;
      const thumbnail = dialog.querySelector<HTMLImageElement>('img[src*="clip_"]');
      const clipId = thumbnail?.src.match(/\/(clip_[a-z\d]+)\//iu)?.[1];
      if (!controls || !button || !actions || !clipId) continue;
      const promotion = Array.from(dialog.querySelectorAll('span')).find(
        (span) => span.textContent === 'Go Watermark Free',
      )?.parentElement?.parentElement;
      const hidden = new Map<HTMLElement, HTMLElement['hidden']>();
      for (const element of [controls, actions, promotion]) {
        if (!element) continue;
        hidden.set(element, element.hidden);
        element.hidden = true;
      }
      const host = document.createElement('div');
      controls.before(host);
      const root = createRoot(host);
      activeDialog = dialog;
      root.render(
        <CleanClipDownload
          clipId={clipId}
          buttonClassName={button.className}
          onClose={() => dialog.querySelector<SVGElement>('svg[data-ds-icon="Cross"]')?.closest('button')?.click()}
        />,
      );
      cleanup = (): void => {
        root.unmount();
        host.remove();
        hidden.forEach((value, element) => {
          element.hidden = value;
        });
      };
      return true;
    }
    return false;
  };

  const click = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const button = target.closest('button');
    if (activeDialog && (!activeDialog.contains(target) || button?.querySelector('svg[data-ds-icon="Cross"]'))) close();
    if (!button?.querySelector('svg[data-ds-icon="Download"]')) return;
    // Wait only for the dialog opened by this click; no page-wide observer or ongoing polling.
    const deadline = performance.now() + 2_000;
    const opened = (): void => {
      frame = 0;
      if (!mount() && performance.now() < deadline) frame = requestAnimationFrame(opened);
    };
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(opened);
  };
  const keydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close();
  };
  const submit = (event: SubmitEvent): void => {
    if (event.target instanceof Node && activeDialog?.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  document.addEventListener('click', click, true);
  document.addEventListener('keydown', keydown, true);
  document.addEventListener('submit', submit, true);
  window.addEventListener('popstate', close);
  mount();
  return (): void => {
    document.removeEventListener('click', click, true);
    document.removeEventListener('keydown', keydown, true);
    document.removeEventListener('submit', submit, true);
    window.removeEventListener('popstate', close);
    close();
  };
}
