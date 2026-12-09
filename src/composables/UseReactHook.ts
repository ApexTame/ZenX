import { log } from '~/lib/logger';

export interface ReactFiber<Props extends object = object> {
  tag?: number;
  child: ReactFiber | null;
  memoizedProps: Props | null;
  memoizedState: ReactHook | null;
  pendingProps: Props | null;
  elementType: unknown;
  type: unknown;
  ref?: unknown;
  stateNode?: unknown;
  return: ReactFiber | null;
  sibling: ReactFiber | null;
  alternate: ReactFiber<Props> | null;
}

export interface ReactHook {
  memoizedState: unknown;
  next: ReactHook | null;
}

const fiberPrefixes = ['__reactFiber$', '__reactInternalInstance$'];

export function getReactFiber(element: Element): ReactFiber | null {
  for (const key in element) {
    if (fiberPrefixes.some((prefix) => key.startsWith(prefix))) {
      return Reflect.get(element, key) as ReactFiber;
    }
  }
  return null;
}

export function findFiberParent<Props extends object>(
  firstFiber: ReactFiber | null,
  matches: (fiber: ReactFiber<Props>) => boolean,
  traversalLimit = 20,
): ReactFiber<Props> | null {
  let fiber = firstFiber;

  for (let depth = 0; fiber && depth <= traversalLimit; depth += 1) {
    const candidate = fiber as ReactFiber<Props>;
    if (candidate.elementType && matches(candidate)) return candidate;
    fiber = fiber.return;
  }

  return null;
}

export function findReactFiberParent<Props extends object>(
  element: Element,
  matches: (fiber: ReactFiber<Props>) => boolean,
  traversalLimit = 20,
): ReactFiber<Props> | null {
  return findFiberParent(getReactFiber(element), matches, traversalLimit);
}

export function getReactRoot(pageDocument: Document): ReactFiber | null {
  const candidates: Node[] = [pageDocument, pageDocument.documentElement];
  if (pageDocument.body) candidates.push(pageDocument.body, ...pageDocument.body.children);
  for (const node of candidates) {
    if (
      node instanceof Element &&
      (node.localName.startsWith('zenx-') || (typeof node.id === 'string' && node.id.startsWith('zenx-')))
    ) {
      continue;
    }
    const key = Object.keys(node).find((name) => name.startsWith('__reactContainer$'));
    if (!key) continue;
    const fiber = Reflect.get(node, key) as ReactFiber;
    return (fiber.stateNode as { current?: ReactFiber } | null)?.current ?? fiber;
  }
  return null;
}

export function visitReactFibers(root: ReactFiber, visit: (fiber: ReactFiber) => void): void {
  const pending = [root];
  while (pending.length) {
    const fiber = pending.pop();
    if (!fiber) continue;
    visit(fiber);
    for (let child = fiber.child; child; child = child.sibling) pending.push(child);
  }
}

export function getReactHost(fiber: ReactFiber): HTMLElement | null {
  if (fiber.stateNode instanceof HTMLElement) return fiber.stateNode;
  for (let child = fiber.child; child; child = child.sibling) {
    const element = getReactHost(child);
    if (element) return element;
  }
  return null;
}

export function findReactComponent<Props extends object>(
  matches: (fiber: ReactFiber<Props>) => boolean,
  root: ReactFiber | null = getReactRoot(document),
): ReactFiber<Props> | null {
  if (!root) return null;
  const pending = [root];
  while (pending.length) {
    const fiber = pending.pop() as ReactFiber<Props>;
    if (matches(fiber)) return fiber;
    for (let child = fiber.child; child; child = child.sibling) pending.push(child);
  }
  return null;
}

export function findReactHost(
  matches: (props: Record<string, unknown>, fiber: ReactFiber) => boolean,
  pageDocument: Document = document,
): HTMLElement | null {
  const fiber = findReactComponent<Record<string, unknown>>(
    (candidate) =>
      typeof candidate.type === 'string' &&
      Boolean(candidate.memoizedProps && matches(candidate.memoizedProps, candidate)),
    getReactRoot(pageDocument),
  );
  return fiber?.stateNode instanceof HTMLElement ? fiber.stateNode : null;
}

type Render<Props> = (this: unknown, props: Props) => unknown;

interface Match<Data> {
  key: string;
  data: Data;
}

interface HookOptions<Props extends object, Data> {
  identify: (fiber: ReactFiber<Props>) => Match<Data> | null;
  hook: (fiber: ReactFiber<Props>, data: Data) => () => void;
  document?: Document;
}

const watchers = new WeakMap<Document, ReturnType<typeof createWatcher>>();
const watcherFrameBudgetMs = 8;

export function watchReactHost(
  matches: (props: Record<string, unknown>, fiber: ReactFiber) => boolean,
  mount: (element: HTMLElement, fiber: ReactFiber) => () => void,
  pageDocument: Document = document,
): () => void {
  return watchReactComponents<Record<string, unknown>, HTMLElement>({
    document: pageDocument,
    identify: (fiber) => {
      if (typeof fiber.type !== 'string' || !fiber.memoizedProps || !matches(fiber.memoizedProps, fiber)) return null;
      return fiber.stateNode instanceof HTMLElement
        ? { key: pageDocument.location.pathname, data: fiber.stateNode }
        : null;
    },
    hook: (fiber, element) => mount(element, fiber),
  });
}

function createWatcher(pageDocument: Document) {
  const subscribers = new Set<(fibers: ReactFiber[]) => void>();
  let frame = 0;
  let scheduled: (() => void) | null = null;
  let commitTimer = 0;
  let scanning = false;
  let pending = false;

  const defer = (callback: () => void): void => {
    const run = (): void => {
      if (scheduled !== run) return;
      scheduled = null;
      frame = 0;
      callback();
    };
    scheduled = run;
    if (pageDocument.hidden) queueMicrotask(run);
    else frame = requestAnimationFrame(run);
  };
  const onVisibilityChange = (): void => {
    if (!pageDocument.hidden || !frame || !scheduled) return;
    cancelAnimationFrame(frame);
    frame = 0;
    queueMicrotask(scheduled);
  };

  const synchronize = (fibers: ReactFiber[], remaining: ((fibers: ReactFiber[]) => void)[]): void => {
    const deadline = performance.now() + watcherFrameBudgetMs;
    try {
      // Reconcile complete integrations, yielding between them so native UI can paint.
      while (remaining.length && subscribers.size) {
        const sync = remaining.shift()!;
        if (subscribers.has(sync)) sync(fibers);
        if (performance.now() >= deadline) break;
      }
    } finally {
      if (remaining.length && subscribers.size) {
        defer(() => synchronize(fibers, remaining));
      } else {
        scanning = false;
        if (pending) {
          pending = false;
          schedule();
        }
      }
    }
  };

  const scan = (): void => {
    if (commitTimer) window.clearTimeout(commitTimer);
    commitTimer = 0;
    const root = getReactRoot(pageDocument);
    const fibers: ReactFiber[] = [];
    if (root) visitReactFibers(root, (fiber) => fibers.push(fiber));
    scanning = true;
    synchronize(fibers, [...subscribers]);
  };
  const schedule = (): void => {
    if (!subscribers.size) return;
    if (scanning) {
      pending = true;
      return;
    }
    if (!scheduled) defer(scan);
  };
  // DOM changes reveal new hosts immediately; commit-only updates can be checked less often.
  const scheduleCommit = (): void => {
    if (pageDocument.hidden || (!scanning && scheduled) || commitTimer) return;
    commitTimer = window.setTimeout(() => {
      commitTimer = 0;
      if (!pageDocument.hidden) schedule();
    }, 1_000);
  };
  const isInsideZenxHost = (node: Node | null): boolean => {
    for (let current: Node | null = node; current; current = current.parentNode) {
      if (current instanceof Element && (current.tagName === 'ZENX-ROOT' || current.tagName === 'ZENX-CONTAINER')) {
        return true;
      }
    }
    return false;
  };
  const isZenxFiber = (initial: ReactFiber | null): boolean => {
    let fiber = initial;
    while (fiber?.return) fiber = fiber.return;
    const container = (fiber?.stateNode as { containerInfo?: Element } | undefined)?.containerInfo;
    return container?.tagName === 'ZENX-ROOT' || container?.tagName === 'ZENX-CONTAINER';
  };
  const isZenxPortalElement = (node: Node): boolean =>
    node instanceof Element &&
    (node.localName.startsWith('zenx-') ||
      (typeof node.id === 'string' && node.id.startsWith('zenx-')) ||
      isZenxFiber(getReactFiber(node)));
  const observer = new MutationObserver((records) => {
    let changed = false;
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (!target || isInsideZenxHost(target)) continue;
      const targetFiber = getReactFiber(target);
      if (isZenxFiber(targetFiber)) continue;
      const controlContent =
        targetFiber?.type === 'button' &&
        findFiberParent<{ showControls?: boolean }>(
          targetFiber,
          (parent) => typeof parent.memoizedProps?.showControls === 'boolean',
          60,
        );
      if (record.type === 'childList') {
        const mutatedElements = [...record.addedNodes, ...record.removedNodes].filter(
          (node): node is Element => node instanceof Element,
        );
        if (mutatedElements.length && mutatedElements.every(isZenxPortalElement)) continue;
        changed = true;
        if (!controlContent && mutatedElements.length) {
          schedule();
          return;
        }
        continue;
      }
      changed = true;
      if (
        record.type === 'attributes' &&
        (record.attributeName === 'id' ||
          record.attributeName === 'data-testid' ||
          record.attributeName === 'data-state')
      ) {
        schedule();
        return;
      }
    }
    // Player button contents, text, and images update props without replacing their hosts.
    if (changed) scheduleCommit();
  });
  // Dragging and hover effects change style/class without changing React hosts.
  observer.observe(pageDocument, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-testid', 'data-state', 'id', 'href', 'src'],
  });
  pageDocument.addEventListener('visibilitychange', onVisibilityChange);
  type Commit = (renderer: number, root: { current?: ReactFiber }, ...args: unknown[]) => unknown;
  const devtools = Reflect.get(pageDocument.defaultView ?? window, '__REACT_DEVTOOLS_GLOBAL_HOOK__') as
    { onCommitFiberRoot?: Commit } | undefined;
  const originalCommit = devtools?.onCommitFiberRoot;
  const onCommit: Commit = function (renderer, root, ...args) {
    const result = originalCommit?.call(devtools, renderer, root, ...args);
    if (root.current === getReactRoot(pageDocument)) scheduleCommit();
    return result;
  };
  if (devtools) devtools.onCommitFiberRoot = onCommit;

  return {
    subscribe(sync: (fibers: ReactFiber[]) => void): () => void {
      subscribers.add(sync);
      schedule();
      return (): void => {
        subscribers.delete(sync);
        if (subscribers.size) return;
        observer.disconnect();
        pageDocument.removeEventListener('visibilitychange', onVisibilityChange);
        if (devtools?.onCommitFiberRoot === onCommit) devtools.onCommitFiberRoot = originalCommit;
        if (frame) cancelAnimationFrame(frame);
        if (commitTimer) window.clearTimeout(commitTimer);
        frame = 0;
        scheduled = null;
        commitTimer = 0;
        scanning = false;
        pending = false;
        watchers.delete(pageDocument);
      };
    },
  };
}

export function watchReactComponents<Props extends object, Data>({
  identify,
  hook,
  document: pageDocument = document,
}: HookOptions<Props, Data>): () => void {
  let mounted = new Map<ReactFiber, { key: string; unhook: () => void }>();
  let warned = false;
  const report = (error: unknown): void => {
    if (!warned) log.warn('Could not synchronize a Kick React integration', error);
    warned = true;
  };
  const unhook = (entry: { unhook: () => void }): void => {
    try {
      entry.unhook();
    } catch (error) {
      report(error);
    }
  };
  let watcher = watchers.get(pageDocument);
  if (!watcher) {
    watcher = createWatcher(pageDocument);
    watchers.set(pageDocument, watcher);
  }

  const unsubscribe = watcher.subscribe((fibers) => {
    const next = new Map<ReactFiber, { key: string; unhook: () => void }>();
    for (const fiber of fibers) {
      try {
        const match = identify(fiber as ReactFiber<Props>);
        if (!match) continue;
        const previousKey = mounted.has(fiber) ? fiber : fiber.alternate;
        const previous = previousKey ? mounted.get(previousKey) : undefined;
        if (previousKey) mounted.delete(previousKey);
        if (previous?.key === match.key) {
          next.set(fiber, previous);
          continue;
        }
        if (previous) unhook(previous);
        next.set(fiber, { key: match.key, unhook: hook(fiber as ReactFiber<Props>, match.data) });
      } catch (error) {
        report(error);
      }
    }
    mounted.forEach(unhook);
    mounted = next;
  });

  return (): void => {
    unsubscribe();
    mounted.forEach(unhook);
    mounted.clear();
  };
}

export function patchReactRenderer<Props extends object>(
  fiber: ReactFiber<Props>,
  wrap: (original: Render<Props>) => Render<Props>,
): () => void {
  if (typeof fiber.type !== 'function') return (): void => undefined;
  const original = fiber.type as Render<Props>;
  const alternate = fiber.alternate;
  const originalAlternate = alternate?.type;
  const wrapped = wrap(original);
  fiber.type = wrapped;
  if (alternate) alternate.type = wrapped;

  return (): void => {
    if (fiber.type === wrapped) fiber.type = original;
    const currentAlternate = fiber.alternate;
    if (currentAlternate?.type === wrapped) {
      currentAlternate.type = currentAlternate === alternate ? originalAlternate : original;
    }
  };
}
