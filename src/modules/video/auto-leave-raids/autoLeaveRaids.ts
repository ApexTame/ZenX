import { findFiberParent, watchReactHost } from '~/composables/UseReactHook';

export function startAutoLeaveRaids(pageDocument: Document = document): () => void {
  return watchReactHost(
    (props, fiber) => {
      if (fiber.type !== 'button' || props.disabled === true) return false;
      const reject = findFiberParent(fiber.return, (parent) => {
        const component = parent.type as { displayName?: string } | null;
        return component?.displayName === 'JoinHostDialog.RejectButton';
      });
      const dialog =
        reject &&
        findFiberParent<{ 'data-state'?: string }>(
          reject.return,
          (parent) => typeof parent.memoizedProps?.['data-state'] === 'string',
        );
      return dialog?.memoizedProps?.['data-state'] === 'open';
    },
    (button) => {
      button.click();
      return (): void => undefined;
    },
    { document: pageDocument, tag: 'button' },
  );
}
