import { getKickRoute } from '~/common/kickRoute';
import { findFiberParent, findReactComponent, watchReactComponents, watchReactHost } from '~/composables/UseReactHook';
import { createObjectId, getActivePlayerVideo, getPlayerVideo } from '~/composables/usePlayerHost';
import { mountComponent } from '~/modules/mountComponent';
import type { MountedComponent } from '~/modules/mountComponent';
import type { LatencyPlacement } from '~/modules/video/latency/latency';
import { Latency } from '~/modules/video/latency/components/Latency';

export function startLatency(placement: LatencyPlacement, pageDocument: Document = document): () => void {
  const identify = createObjectId();
  const videos = new Set<HTMLVideoElement>();
  const chatMounts = new Map<HTMLElement, MountedComponent>();
  let chatVideo: HTMLVideoElement | null = null;
  const renderChat = (): void => {
    if (placement !== 'chat') return;
    const active =
      videos.size > 1 ? getActivePlayerVideo(videos, pageDocument) : (videos.values().next().value ?? null);
    if (chatVideo === active) return;
    chatVideo = active;
    chatMounts.forEach((mount, host) =>
      mount.render(active ? <Latency video={active} host={host} placement={placement} /> : null),
    );
  };
  const stopVideo = watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => {
      if (!(host instanceof HTMLVideoElement)) return (): void => undefined;
      videos.add(host);
      if (placement === 'chat' && videos.size === 2) pageDocument.addEventListener('focusin', renderChat);
      renderChat();
      return (): void => {
        videos.delete(host);
        if (placement === 'chat' && videos.size === 1) pageDocument.removeEventListener('focusin', renderChat);
        renderChat();
      };
    },
    { document: pageDocument, id: 'video-player' },
  );
  const stopTargets = watchReactComponents<
    Record<string, unknown>,
    { host: HTMLElement; before: Node | null; video: HTMLVideoElement | null }
  >({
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
          )
        )
          return null;
        const host = fiber.stateNode.parentElement;
        const video = getPlayerVideo(fiber.stateNode);
        if (!host || !video || !videos.has(video)) return null;
        return {
          key: `${route.channelSlug}:${identify(video)}:${identify(host)}`,
          data: { host, before: fiber.stateNode.nextSibling, video },
        };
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
      return { key: route.channelSlug, data: { host: fiber.stateNode, before: null, video: null } };
    },
    hook: (_fiber, { host, before, video }) => {
      const source = video ?? chatVideo;
      const mount = mountComponent(
        host,
        source ? <Latency video={source} host={host} placement={placement} /> : null,
        before,
      );
      if (!video) chatMounts.set(host, mount);
      return (): void => {
        if (chatMounts.get(host) === mount) chatMounts.delete(host);
        mount.unmount();
      };
    },
  });

  return (): void => {
    stopTargets();
    stopVideo();
  };
}
