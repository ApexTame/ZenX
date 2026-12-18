import { getKickRoute } from '~/common/kickRoute';
import { findFiberParent, findReactComponent, watchReactComponents, watchReactHost } from '~/composables/UseReactHook';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { mountComponent } from '~/modules/mountComponent';
import type { MountedComponent } from '~/modules/mountComponent';
import type { LatencyPlacement } from '~/modules/video/latency/latency';
import { Latency } from '~/modules/video/latency/components/Latency';

export function startLatency(placement: LatencyPlacement, pageDocument: Document = document): () => void {
  let video: HTMLVideoElement | null = null;
  const mounts = new Map<HTMLElement, MountedComponent>();
  const render = (): void =>
    mounts.forEach((mount, host) =>
      mount.render(video ? <Latency video={video} host={host} placement={placement} /> : null),
    );
  const stopVideo = watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => {
      if (!(host instanceof HTMLVideoElement)) return (): void => undefined;
      video = host;
      render();
      return (): void => {
        if (video !== host) return;
        video = null;
        render();
      };
    },
    { document: pageDocument, id: 'video-player' },
  );
  const stopTargets = watchReactComponents<Record<string, unknown>, { host: HTMLElement; before: Node | null }>({
    document: pageDocument,
    filter: 'host',
    hostTag: placement === 'player' ? 'span' : ['span', 'h2'],
    enabled: () => getKickRoute(pageDocument.location.pathname, pageDocument.location.search).kind === 'channel',
    identify: (fiber) => {
      if (!(fiber.stateNode instanceof HTMLElement)) return null;
      if (placement === 'player' ? fiber.type !== 'span' : fiber.type !== 'span' && fiber.type !== 'h2') return null;
      const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
      if (route.kind !== 'channel') return null;
      const label = fiber.memoizedProps?.children;
      if (placement === 'player') {
        if (
          typeof label !== 'string' ||
          !/^\d+(?::\d{2}){1,2}$/u.test(label) ||
          !findFiberParent(
            fiber.return,
            (parent) => Boolean(parent.memoizedProps && 'startedAt' in parent.memoizedProps),
            2,
          ) ||
          getPlayerVideo(fiber.stateNode) !== video
        )
          return null;
        const host = fiber.stateNode.parentElement;
        return host ? { key: route.channelSlug, data: { host, before: fiber.stateNode.nextSibling } } : null;
      }
      if (
        typeof label !== 'string' ||
        label.toLowerCase() !== 'chat' ||
        !findFiberParent<{ id?: string }>(fiber.return, (parent) => parent.memoizedProps?.id === 'channel-chatroom', 60)
      )
        return null;
      const header = findFiberParent(fiber.return, (parent) => typeof parent.type === 'string', 8);
      if (
        header?.type !== 'div' ||
        !findReactComponent<Record<string, unknown>>(
          (child) => child.type === 'button' && child.memoizedProps?.['aria-label'] === 'Collapse chat',
          header,
        )
      )
        return null;
      return { key: route.channelSlug, data: { host: fiber.stateNode, before: null } };
    },
    hook: (_fiber, { host, before }) => {
      const mount = mountComponent(host, null, before);
      mounts.set(host, mount);
      render();
      return (): void => {
        mounts.delete(host);
        mount.unmount();
      };
    },
  });

  return (): void => {
    stopTargets();
    stopVideo();
  };
}
