import { findFiberParent, watchReactHost } from '~/composables/UseReactHook';

const rejectDelay = 1_000;

export function startAutoLeaveRaids(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;
  return watchReactHost(
    (props, fiber) =>
      fiber.type === 'button' &&
      props.disabled !== true &&
      Boolean(
        findFiberParent(fiber.return, (parent) => {
          const component = parent.type as { displayName?: string } | null;
          return component?.displayName === 'JoinHostDialog.RejectButton';
        }),
      ),
    (button) => {
      const timer = pageWindow.setTimeout(() => {
        if (button.isConnected && button instanceof HTMLButtonElement && !button.disabled) button.click();
      }, rejectDelay);
      return (): void => pageWindow.clearTimeout(timer);
    },
    pageDocument,
  );
}
