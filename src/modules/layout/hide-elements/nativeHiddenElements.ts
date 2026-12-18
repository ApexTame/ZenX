import { findFiberParent, findReactComponent } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

export function isNavigationSearch(props: Record<string, unknown>, fiber: ReactFiber): boolean {
  if (fiber.type === 'form') {
    return Boolean(findFiberParent(fiber.return, (parent) => parent.type === 'nav' || parent.type === 'header'));
  }
  if (fiber.type === 'a') {
    return (
      (props.href === '/search' || props['aria-label'] === 'Search') &&
      Boolean(findFiberParent(fiber.return, (parent) => parent.type === 'nav'))
    );
  }
  if (
    fiber.type === 'div' &&
    fiber.stateNode instanceof HTMLElement &&
    fiber.stateNode.parentElement?.tagName === 'NAV' &&
    fiber.stateNode.parentElement.parentElement?.tagName === 'HEADER'
  ) {
    return Boolean(
      fiber.stateNode.querySelector('button[aria-label="Search"], input[type="search"], input[role="combobox"]'),
    );
  }
  return false;
}

export function isRecommendedChannels(_props: Record<string, unknown>, fiber: ReactFiber): boolean {
  if (fiber.type !== 'section') return false;
  if (!(fiber.stateNode instanceof HTMLElement) || !fiber.stateNode.closest('#sidebar-wrapper')) return false;
  return Boolean(
    findReactComponent<Record<string, unknown>>(
      (child) =>
        typeof child.memoizedProps?.['data-testid'] === 'string' &&
        child.memoizedProps['data-testid'].startsWith('sidebar-recommended-channel'),
      fiber,
    ),
  );
}

export function isChatPanel(_props: Record<string, unknown>, fiber: ReactFiber): boolean {
  if (fiber.type !== 'aside' && fiber.type !== 'div') return false;
  // Current channel layouts wrap chat in a channel-owned div; older layouts use aside.
  if (fiber.type === 'div') {
    let child = fiber.child;
    while (child) {
      const props = child.memoizedProps as { channelId?: unknown; channelSlug?: unknown } | null;
      if (typeof props?.channelId === 'number' && typeof props.channelSlug === 'string') break;
      child = child.sibling;
    }
    if (!child) return false;
  }
  return Boolean(
    findReactComponent<Record<string, unknown>>(
      (child) => child.memoizedProps?.id === 'channel-chatroom' || child.memoizedProps?.id === 'chatroom-messages',
      fiber,
    ),
  );
}

export function isChatSendButton(props: Record<string, unknown>, fiber: ReactFiber): boolean {
  if (props.id === 'send-message-button') return true;
  if (fiber.type !== 'button' || !(fiber.stateNode instanceof HTMLElement)) return false;
  return Boolean(
    fiber.stateNode.querySelector('svg[data-ds-icon="Send"]') &&
    fiber.stateNode.parentElement?.querySelector('#chat-input-wrapper'),
  );
}

export function isPinnedKicks(_props: Record<string, unknown>, fiber: ReactFiber): boolean {
  if (fiber.type !== 'div') return false;
  const banner = fiber.return?.type as { displayName?: string } | undefined;
  if (banner?.displayName !== 'ChatBannerRoot' && banner?.displayName !== 'ChatroomBanner.Root') return false;
  return Boolean(
    findReactComponent<Record<string, unknown>>(
      (child) =>
        typeof child.type === 'function' &&
        typeof child.memoizedProps?.cost === 'number' &&
        typeof child.memoizedProps.createdAt === 'string' &&
        typeof child.memoizedProps.expiresAt === 'string',
      fiber,
    ),
  );
}
