import { createElement } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { watchReactComponents, findFiberParent, getReactHost } from '~/composables/UseReactHook';
import { getChannelViewerCount } from '~/lib/Kick/getChannel';
import { mountComponent } from '~/modules/mountComponent';
import { ViewerCount } from '~/modules/show-hidden-viewer-count/components/ViewerCount';

export function showHiddenViewerCount(): () => void {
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
      const text = label.firstChild;
      if (!(text instanceof Text)) return (): void => undefined;
      const original = text.data;
      const formatted = Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(count);
      // Keep Kick's text node and badge intact so its next React update still owns them.
      text.data = formatted;
      if (thumbnail) label.classList.add('zenx-thumbnail-viewer-count');
      return (): void => {
        if (text.data === formatted) text.data = original;
        if (thumbnail) label.classList.remove('zenx-thumbnail-viewer-count');
      };
    },
  });
  const stopChannel = watchReactComponents<Record<string, unknown>, { slug: string; count: number | null }>({
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (typeof fiber.type !== 'function' || typeof props?.slug !== 'string' || typeof props.livestreamId !== 'number')
        return null;
      const route = getKickRoute(window.location.pathname);
      if (route.kind !== 'channel' || props.slug !== route.channelSlug) return null;
      for (let hook = fiber.memoizedState; hook; hook = hook.next) {
        const data = asRecord(asRecord(hook.memoizedState)?.data);
        if (typeof data?.showViewCount !== 'boolean') continue;
        if (data.showViewCount) return null;
        const count = typeof data.viewerCount === 'number' ? data.viewerCount : null;
        return { key: `${props.livestreamId}:${count}`, data: { slug: route.channelSlug, count } };
      }
      return null;
    },
    hook: (fiber, { slug, count }) => {
      const host = findFiberParent(fiber.return, (parent) => typeof parent.type === 'string', 100)?.stateNode;
      if (!(host instanceof HTMLElement)) return (): void => undefined;
      const anchor = fiber.sibling ? getReactHost(fiber.sibling) : null;
      const component = mountComponent(host, count === null ? null : createElement(ViewerCount, { count }), anchor);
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
