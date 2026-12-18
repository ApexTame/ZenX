/* eslint-disable react-refresh/only-export-components */
import { Component, Fragment } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { asRecord } from '~/common/objects';
import { createObjectId } from '~/composables/usePlayerHost';
import { log } from '~/lib/logger';
import type { ReactFiber } from '~/composables/UseReactHook';
import { watchReactComponents } from '~/composables/UseReactHook';

export interface MountedComponent {
  render: (node: ReactNode) => void;
  unmount: () => void;
}

interface MountProps {
  children: ReactNode;
  target: Element | DocumentFragment | null;
  before: Node | null;
  order: number;
}

class MountBoundary extends Component<MountProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    log.warn('Could not render a ZenX component', error);
  }

  componentDidMount(): void {
    const pageDocument = this.props.target?.ownerDocument;
    if (pageDocument && this.props.before) documents.get(pageDocument)?.trackPlacement(this);
    this.place();
  }

  componentWillUnmount(): void {
    const pageDocument = this.props.target?.ownerDocument;
    if (pageDocument) documents.get(pageDocument)?.untrackPlacement(this);
  }

  componentDidUpdate(previous: MountProps): void {
    if (previous.target !== this.props.target || previous.before !== this.props.before) {
      const previousDocument = previous.target?.ownerDocument;
      if (previousDocument) documents.get(previousDocument)?.untrackPlacement(this, previous.target);
      const pageDocument = this.props.target?.ownerDocument;
      if (pageDocument && this.props.before) documents.get(pageDocument)?.trackPlacement(this);
    }
    this.place();
  }

  private nodes(): Node[] {
    const { target } = this.props;
    if (!target) return [];
    const fiber = Reflect.get(this, '_reactInternals') as ReactFiber | undefined;
    if (!fiber) return [];
    const nodes = new Set<Node>();
    const collect = (first: ReactFiber | null): void => {
      for (let child = first; child; child = child.sibling) {
        if (child.tag === 4) continue;
        if (child.stateNode instanceof Node) {
          if (child.stateNode.parentNode === target) nodes.add(child.stateNode);
        } else collect(child.child);
      }
    };
    collect(fiber.child);
    if (fiber.alternate) collect(fiber.alternate.child);
    // Bailed-out subtrees can retain either fiber. Keep attached nodes in their committed DOM order.
    return [...target.childNodes].filter((node) => nodes.has(node));
  }

  place(): void {
    const { target, before } = this.props;
    if (!target || !before || before.parentNode !== target) return;
    const nodes = this.nodes();
    if (nodes.includes(before)) return;
    const placements = target.ownerDocument && documents.get(target.ownerDocument)?.placements;
    const peers = [...(placements ?? [])]
      .filter((mount) => mount.props.target === target && mount.props.before === before)
      .sort((left, right) => left.props.order - right.props.order);
    let next = before;
    // Peers sharing an anchor must keep their order instead of repeatedly moving past each other.
    for (const peer of peers.slice(peers.indexOf(this) + 1)) {
      const first = peer.nodes()[0];
      if (first) {
        next = first;
        break;
      }
    }
    for (const node of nodes.reverse()) {
      if (node.nextSibling !== next) target.insertBefore(node, next);
      next = node;
    }
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

const documents = new WeakMap<Document, ReturnType<typeof createMountOwner>>();

function createMountOwner(pageDocument: Document) {
  const host = pageDocument.createElement('zenx-root');
  host.id = 'zenx-root';
  const root = createRoot(host);
  const entries = new Map<number, ReactNode>();
  const placements = new Set<MountBoundary>();
  const observedTargets = new Map<Node, number>();
  const observer = new MutationObserver((records) => {
    if (!placements.size) return;
    const targets = new Set(records.map((record) => record.target));
    placements.forEach((mount) => {
      if (mount.props.target && targets.has(mount.props.target)) mount.place();
    });
  });
  // Observe only the specific host parents that hold anchored siblings, never the whole document subtree.
  const rebuildObserver = (): void => {
    observer.disconnect();
    for (const target of observedTargets.keys()) {
      observer.observe(target, { childList: true });
    }
  };
  const trackPlacement = (mount: MountBoundary): void => {
    if (placements.has(mount) || !mount.props.target) return;
    placements.add(mount);
    const count = observedTargets.get(mount.props.target) ?? 0;
    observedTargets.set(mount.props.target, count + 1);
    if (count === 0) observer.observe(mount.props.target, { childList: true });
  };
  const untrackPlacement = (mount: MountBoundary, target: Node | null = mount.props.target): void => {
    if (!placements.delete(mount) || !target) return;
    const count = observedTargets.get(target) ?? 0;
    if (count <= 1) {
      observedTargets.delete(target);
      rebuildObserver();
    } else {
      observedTargets.set(target, count - 1);
    }
  };
  let nextId = 0;
  let pending = false;

  const schedule = (): void => {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      if (!entries.size) {
        observer.disconnect();
        observedTargets.clear();
        root.unmount();
        host.remove();
        documents.delete(pageDocument);
        return;
      }
      if (!host.isConnected) (pageDocument.body ?? pageDocument.documentElement).append(host);
      root.render([...entries.values()]);
    });
  };

  return {
    placements,
    trackPlacement,
    untrackPlacement,
    mount(
      target: Element | DocumentFragment | null,
      node: ReactNode,
      before: Node | null,
      order: number,
    ): MountedComponent {
      const id = nextId++;
      let mounted = true;
      const render = (content: ReactNode): void => {
        if (!mounted) return;
        const element = (
          <MountBoundary key={id} target={target} before={before} order={order}>
            {content}
          </MountBoundary>
        );
        entries.set(id, target ? createPortal(element, target, String(id)) : element);
        schedule();
      };
      render(node);
      return {
        render,
        unmount: (): void => {
          if (!mounted) return;
          mounted = false;
          entries.delete(id);
          schedule();
        },
      };
    },
  };
}

export function ComponentPortal({
  target,
  before = null,
  children,
}: {
  target: Element;
  before?: Node | null;
  children: ReactNode;
}): ReactNode {
  return createPortal(
    <MountBoundary target={target} before={before} order={0}>
      {children}
    </MountBoundary>,
    target,
  );
}

export function mountComponent(
  target: Element | DocumentFragment | null,
  node: ReactNode = null,
  before: Node | null = null,
  order = 0,
): MountedComponent {
  const pageDocument = target?.ownerDocument ?? document;
  let owner = documents.get(pageDocument);
  if (!owner) {
    owner = createMountOwner(pageDocument);
    documents.set(pageDocument, owner);
  }
  return owner.mount(target, node, before, order);
}

interface ControlOptions {
  id: string;
  target: 'player' | 'channel';
  order: number;
  visible?: () => boolean;
  content: ReactNode | ((host: HTMLElement) => ReactNode);
}

const controls = new WeakMap<Document, Map<ControlOptions['target'], ReturnType<typeof createControlGroup>>>();

function createControlGroup(pageDocument: Document, target: ControlOptions['target']) {
  const entries = new Map<string, ControlOptions>();
  const mounts = new Map<MountedComponent, HTMLElement>();
  const identify = createObjectId();
  const render = (host: HTMLElement): ReactNode =>
    [...entries.values()]
      .filter((entry) => entry.visible?.() !== false)
      .sort((left, right) => left.order - right.order)
      .map((entry) => (
        <Fragment key={entry.id}>{typeof entry.content === 'function' ? entry.content(host) : entry.content}</Fragment>
      ));
  const refresh = (): void => mounts.forEach((host, mount) => mount.render(render(host)));
  const stopAnchor = watchReactComponents<Record<string, unknown>, HTMLElement>({
    document: pageDocument,
    filter: 'host',
    hostTestId: target === 'player' ? 'video-player-pip' : 'sub-button',
    identify: (fiber) => {
      if (!(fiber.stateNode instanceof HTMLElement)) return null;
      // Kick renders desktop and mobile Subscribe buttons as siblings inside one display:contents wrapper.
      if (
        target === 'channel' &&
        fiber.stateNode.parentElement?.querySelector(':scope > [data-testid="sub-button"]') !== fiber.stateNode
      ) {
        return null;
      }
      return { key: pageDocument.location.pathname, data: fiber.stateNode };
    },
    hook: (_fiber, anchor) => {
      if (!anchor.parentElement) return (): void => undefined;
      const mount = mountComponent(anchor.parentElement, render(anchor), anchor);
      mounts.set(mount, anchor);
      return (): void => {
        mounts.delete(mount);
        mount.unmount();
      };
    },
  });

  const stopVideo =
    target === 'player'
      ? watchReactComponents<Record<string, unknown>, HTMLVideoElement>({
          document: pageDocument,
          filter: 'host',
          hostId: 'video-player',
          identify: (fiber) =>
            fiber.type === 'video' && fiber.stateNode instanceof HTMLVideoElement
              ? { key: `${pageDocument.location.pathname}:${identify(fiber.stateNode)}`, data: fiber.stateNode }
              : null,
          hook: (_fiber, video) => {
            const lifetime = new AbortController();
            for (const event of ['loadedmetadata', 'playing'])
              video.addEventListener(event, refresh, { signal: lifetime.signal });
            refresh();
            return (): void => {
              lifetime.abort();
              refresh();
            };
          },
        })
      : null;

  const stopPlayer =
    target === 'player'
      ? watchReactComponents<Record<string, unknown>, null>({
          document: pageDocument,
          prop: 'videoPlayer',
          identify: (fiber) => {
            const player = asRecord(fiber.memoizedProps?.videoPlayer);
            return player && typeof player.getHTMLVideoElement === 'function'
              ? { key: `${pageDocument.location.pathname}:${identify(player)}`, data: null }
              : null;
          },
          hook: () => {
            refresh();
            return refresh;
          },
        })
      : null;

  const stop = (): void => {
    stopPlayer?.();
    stopVideo?.();
    stopAnchor();
  };

  return {
    add(options: ControlOptions): () => void {
      entries.set(options.id, options);
      refresh();
      return (): void => {
        entries.delete(options.id);
        refresh();
        if (entries.size) return;
        stop();
        controls.get(pageDocument)?.delete(target);
      };
    },
  };
}

export function mountControl(pageDocument: Document, options: ControlOptions): () => void {
  let groups = controls.get(pageDocument);
  if (!groups) {
    groups = new Map();
    controls.set(pageDocument, groups);
  }
  let group = groups.get(options.target);
  if (!group) {
    group = createControlGroup(pageDocument, options.target);
    groups.set(options.target, group);
  }
  return group.add(options);
}
