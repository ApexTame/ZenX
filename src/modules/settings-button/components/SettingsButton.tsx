/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from 'react';
import { UpdateDot } from '~/app/settings/components/UpdateDot';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import { useUpdateNotices } from '~/composables/useUpdateNotices';
import { findFiberParent, getReactHost, watchReactComponents, watchReactHost } from '~/composables/UseReactHook';
import { createObjectId } from '~/composables/usePlayerHost';
import { ComponentPortal, mountComponent } from '~/modules/mountComponent';
import { openSettings } from '~/store/settings';
import { Tooltip } from '~/UI/Tooltip';

function SettingsButton({ popout = false }: { popout?: boolean }): React.JSX.Element {
  const updates = useUpdateNotices();

  return (
    <Tooltip content="ZenX" placement="bottom">
      <button
        type="button"
        className="zenx-options-button"
        data-popout={popout || undefined}
        onClick={openSettings}
        aria-label={updates.hasUnread ? 'Open ZenX settings, new updates available' : 'Open ZenX settings'}
      >
        <ZenXIcon />
        {updates.hasUnread && <UpdateDot />}
      </button>
    </Tooltip>
  );
}

function hasReactFiber(element: Element): boolean {
  return Object.keys(element).some((key) => key.startsWith('__reactFiber$'));
}

function findDirectChild(container: HTMLElement, target: HTMLElement): Element | null {
  let current: HTMLElement | null = target;
  while (current && current.parentElement !== container) {
    current = current.parentElement;
  }
  return current && current !== container ? current : null;
}

function resolveBeforeNode(container: HTMLElement, anchor: HTMLElement, popout: boolean): Node | null {
  if (popout) return null;

  const anchorChild = findDirectChild(container, anchor);
  if (!anchorChild) return container.firstChild;

  if (anchor.dataset.testid === 'kicks-top-nav') {
    let candidate = anchorChild.previousElementSibling;
    while (candidate?.classList.contains('zenx-options-button')) {
      candidate = candidate.previousElementSibling;
    }
    if (candidate && hasReactFiber(candidate) && !candidate.querySelector('input, form')) {
      return candidate;
    }
  }

  return anchorChild;
}

function AnchoredSettingsButton({
  container,
  anchor,
  popout,
}: {
  container: HTMLElement;
  anchor: HTMLElement;
  popout: boolean;
}): React.JSX.Element {
  const [before, setBefore] = useState<Node | null>(() => resolveBeforeNode(container, anchor, popout));

  useEffect(() => {
    if (popout || anchor.dataset.testid !== 'kicks-top-nav') return;

    const update = (): void => {
      const next = resolveBeforeNode(container, anchor, popout);
      setBefore((current) => (current === next ? current : next));
    };

    update();
    const observer = new MutationObserver(update);
    observer.observe(container, { childList: true });
    return (): void => observer.disconnect();
  }, [anchor, container, popout]);

  return (
    <ComponentPortal target={container} before={before}>
      <SettingsButton popout={popout} />
    </ComponentPortal>
  );
}

export function mountSettingsButton(): () => void {
  const mountAnchor = (
    anchor: HTMLElement,
    fiber: Parameters<Parameters<typeof watchReactHost>[1]>[1],
  ): (() => void) => {
    const navigation = findFiberParent(fiber, (parent) => parent.type === 'header' || parent.type === 'nav', 100);
    const navigationHost = navigation && getReactHost(navigation);
    if (!navigationHost?.contains(anchor)) return (): void => undefined;
    const directChild = findDirectChild(navigationHost, anchor);
    const actions = directChild instanceof HTMLElement ? directChild : navigationHost;
    return mountComponent(null, <AnchoredSettingsButton container={actions} anchor={anchor} popout={false} />).unmount;
  };

  const stopNav = watchReactHost(
    (props) => props['data-testid'] === 'kicks-top-nav' || props['data-testid'] === 'login',
    mountAnchor,
    { testId: ['kicks-top-nav', 'login'] },
  );

  if (window.location.hostname === 'dashboard.kick.com') {
    const stopDashboard = watchReactHost((props) => props.href === 'https://live.kick.com', mountAnchor, { tag: 'a' });
    return (): void => {
      stopDashboard();
      stopNav();
    };
  }

  const headerId = createObjectId();
  const stopPopout = watchReactComponents<{ id?: string }, { anchor: HTMLElement; header: HTMLElement }>({
    filter: 'host',
    hostId: 'chatroom-messages',
    enabled: () => window.location.pathname.includes('/popout/'),
    identify: (fiber) => {
      const anchor = fiber.stateNode;
      if (!(anchor instanceof HTMLElement) || fiber.memoizedProps?.id !== 'chatroom-messages') return null;
      const header =
        anchor.closest('#channel-chatroom')?.querySelector('[data-header="true"]') ??
        anchor.parentElement?.parentElement?.previousElementSibling;
      if (!(header instanceof HTMLElement)) return null;
      return { key: `${window.location.pathname}:${headerId(header)}`, data: { anchor, header } };
    },
    hook: (_fiber, { anchor, header }) =>
      mountComponent(
        null,
        <AnchoredSettingsButton
          container={header}
          anchor={anchor}
          popout={window.location.pathname.startsWith('/popout/')}
        />,
      ).unmount,
  });
  return (): void => {
    stopPopout();
    stopNav();
  };
}
