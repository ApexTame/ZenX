import { mountComponent } from '~/modules/mountComponent';
import { asRecord } from '~/common/objects';
import { findFiberParent, visitReactFibers, watchReactComponents } from '~/composables/UseReactHook';
import CleanClipDownload from '~/modules/video/clean-clips/components/CleanClipDownload';

interface DownloadDialog {
  dialog: HTMLElement;
  controls: HTMLElement;
  submit: HTMLButtonElement;
  close: HTMLButtonElement | null;
  promotion: HTMLElement | null;
  clipId: string;
}

export function mountCleanClips(): () => void {
  return watchReactComponents<Record<string, unknown>, DownloadDialog>({
    identify: (fiber) => {
      if (
        typeof fiber.type !== 'string' ||
        fiber.memoizedProps?.role !== 'dialog' ||
        !(fiber.stateNode instanceof HTMLElement)
      )
        return null;
      let controls: HTMLElement | null = null;
      let submit: HTMLButtonElement | null = null;
      let close: HTMLButtonElement | null = null;
      let promotion: HTMLElement | null = null;
      let clipId = '';
      visitReactFibers(fiber, (child) => {
        const props = asRecord(child.memoizedProps);
        if (
          child.type === 'label' &&
          (props?.children === 'Show KICK watermark' ||
            (Array.isArray(props?.children) && props.children.includes('Show KICK watermark'))) &&
          child.stateNode instanceof HTMLElement
        ) {
          controls = child.stateNode.parentElement?.parentElement ?? null;
        }
        if (child.type === 'button' && props?.type === 'submit' && child.stateNode instanceof HTMLButtonElement)
          submit = child.stateNode;
        if (child.type === 'img' && typeof props?.src === 'string')
          clipId ||= props.src.match(/\/(clip_[a-z\d]+)\//iu)?.[1] ?? '';
        if (
          child.type === 'span' &&
          props?.children === 'Go Watermark Free' &&
          child.stateNode instanceof HTMLElement
        ) {
          promotion = child.stateNode.parentElement?.parentElement ?? null;
        }
        if (child.type === 'svg' && props?.['data-ds-icon'] === 'Cross') {
          const button = findFiberParent(child, (parent) => parent.type === 'button')?.stateNode;
          if (button instanceof HTMLButtonElement) close = button;
        }
      });
      return controls && submit && clipId
        ? { key: clipId, data: { dialog: fiber.stateNode, controls, submit, close, promotion, clipId } }
        : null;
    },
    hook: (_fiber, { dialog, controls, submit, close, promotion, clipId }) => {
      if (!controls.parentElement) return (): void => undefined;
      const hidden = new Map<HTMLElement, HTMLElement['hidden']>();
      for (const element of [controls, submit.parentElement, promotion]) {
        if (!element) continue;
        hidden.set(element, element.hidden);
        element.hidden = true;
      }
      const component = mountComponent(
        controls.parentElement,
        <CleanClipDownload clipId={clipId} buttonClassName={submit.className} onClose={() => close?.click()} />,
        controls,
      );
      const preventNativeDownload = (event: SubmitEvent): void => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      dialog.addEventListener('submit', preventNativeDownload, true);
      return (): void => {
        component.unmount();
        hidden.forEach((value, element) => {
          element.hidden = value;
        });
        dialog.removeEventListener('submit', preventNativeDownload, true);
      };
    },
  });
}
