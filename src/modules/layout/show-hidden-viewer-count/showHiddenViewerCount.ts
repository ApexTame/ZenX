import { createElement } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { watchReactComponents, findFiberParent, findReactComponent } from '~/composables/UseReactHook';
import { getChannelViewerCount } from '~/lib/Kick/getChannel';
import { mountComponent } from '~/modules/mountComponent';
import { ViewerCount } from '~/modules/layout/show-hidden-viewer-count/components/ViewerCount';
import { NativeViewerLabel } from '~/modules/layout/show-hidden-viewer-count/components/NativeViewerLabel';

export function showHiddenViewerCount(): () => void {
  const fontSizes = new WeakMap<HTMLElement, string>();
  const stopLabels = watchReactComponents<
    Record<string, unknown>,
    { label: HTMLElement; count: number; thumbnail: boolean }
  >({
    identify: (fiber) => {
      if (
        fiber.type !== 'span' ||
        fiber.memoizedProps?.children !== 'LIVE' ||
        !(fiber.stateNode instanceof HTMLElement)
      )
        return null;
      for (let parent = fiber.return; parent; parent = parent.return) {
        const props = asRecord(parent.memoizedProps);
        if (props?.showViewCount === false && typeof props.count === 'number') {
          return { key: String(props.count), data: { label: fiber.stateNode, count: props.count, thumbnail: false } };
        }
        const stream = asRecord(props?.livestream);
        if (stream && typeof stream.viewerCount === 'number') {
          return {
            key: `${stream.id}:${stream.viewerCount}`,
            data: { label: fiber.stateNode, count: stream.viewerCount, thumbnail: true },
          };
        }
      }
      return null;
    },
    hook: (_fiber, { label, count, thumbnail }) => {
      const fontSize = fontSizes.get(label) ?? getComputedStyle(label).fontSize;
      fontSizes.set(label, fontSize);
      return mountComponent(label, createElement(NativeViewerLabel, { count, thumbnail, fontSize })).unmount;
    },
  });
  const stopChannel = watchReactComponents<
    Record<string, unknown>,
    { anchor: HTMLButtonElement; slug: string; count: number | null }
  >({
    identify: (fiber) => {
      if (fiber.type !== 'button' || !(fiber.stateNode instanceof HTMLButtonElement)) return null;
      const route = getKickRoute(window.location.pathname);
      if (route.kind !== 'channel') return null;
      const share = findReactComponent<Record<string, unknown>>(
        (child) => child.type === 'svg' && child.memoizedProps?.['data-ds-icon'] === 'Share',
        fiber,
      );
      if (!share) return null;
      const host = findFiberParent(fiber.return, (parent) => typeof parent.type === 'string', 100);
      if (!(host?.stateNode instanceof HTMLElement) || fiber.stateNode.parentElement !== host.stateNode) return null;
      const viewers = findReactComponent<Record<string, unknown>>(
        (child) =>
          typeof child.type === 'function' &&
          child.memoizedProps?.slug === route.channelSlug &&
          typeof child.memoizedProps.livestreamId === 'number',
        host,
      );
      if (!viewers) return null;
      for (let hook = viewers.memoizedState; hook; hook = hook.next) {
        const data = asRecord(asRecord(hook.memoizedState)?.data);
        if (typeof data?.showViewCount !== 'boolean') continue;
        if (data.showViewCount) return null;
        const count = typeof data.viewerCount === 'number' ? data.viewerCount : null;
        return {
          key: `${viewers.memoizedProps?.livestreamId}:${count}`,
          data: { anchor: fiber.stateNode, slug: route.channelSlug, count },
        };
      }
      return null;
    },
    hook: (_fiber, { anchor, slug, count }) => {
      if (!anchor.parentElement) return (): void => undefined;
      const component = mountComponent(
        anchor.parentElement,
        count === null ? null : createElement(ViewerCount, { count }),
        anchor,
      );
      if (count !== null) return component.unmount;
      let request: AbortController | null = null;
      const refresh = (): void => {
        request?.abort();
        const controller = new AbortController();
        request = controller;
        void getChannelViewerCount(slug, controller.signal)
          .then((value) => {
            if (!controller.signal.aborted)
              component.render(value === null ? null : createElement(ViewerCount, { count: value }));
          })
          .catch(() => undefined);
      };
      refresh();
      const timer = window.setInterval(refresh, 30_000);
      return (): void => {
        request?.abort();
        window.clearInterval(timer);
        component.unmount();
      };
    },
  });
  return (): void => {
    stopLabels();
    stopChannel();
  };
}
