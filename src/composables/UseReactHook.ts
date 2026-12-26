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
  queue?: unknown;
}

const knownFiberKeys: string[] = [];
const maxKnownFiberKeys = 8;

function isFiberKey(key: string): boolean {
  return key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$');
}

export function getReactFiber(element: Element): ReactFiber | null {
  for (let i = 0; i < knownFiberKeys.length; i += 1) {
    const fiber = Reflect.get(element, knownFiberKeys[i]!) as ReactFiber | undefined;
    if (fiber) return fiber;
  }
  const keys = Object.keys(element);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i]!;
    if (!isFiberKey(key)) continue;
    const fiber = Reflect.get(element, key) as ReactFiber | undefined;
    if (!fiber) continue;
    if (!knownFiberKeys.includes(key)) {
      if (knownFiberKeys.length >= maxKnownFiberKeys) knownFiberKeys.shift();
      knownFiberKeys.push(key);
    }
    return fiber;
  }
  return null;
}

export function getCurrentReactFiber<Props extends object>(fiber: ReactFiber<Props>): ReactFiber<Props> {
  if (!fiber.alternate) return fiber;
  let root: ReactFiber = fiber;
  while (root.return) root = root.return;
  const current = (root.stateNode as { current?: ReactFiber } | null)?.current;
  return current && current !== root ? fiber.alternate : fiber;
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

const reactRootCache = new WeakMap<Document, string>();

function readContainerFiber(node: Node, key: string): ReactFiber | null {
  const fiber = Reflect.get(node, key) as ReactFiber | undefined;
  if (!fiber) return null;
  return (fiber.stateNode as { current?: ReactFiber } | null)?.current ?? fiber;
}

export function getReactRoot(pageDocument: Document): ReactFiber | null {
  const cachedKey = reactRootCache.get(pageDocument);
  if (cachedKey) {
    const root = readContainerFiber(pageDocument, cachedKey);
    if (root) return root;
    reactRootCache.delete(pageDocument);
  }

  const candidates: Node[] = [pageDocument, pageDocument.documentElement];
  if (pageDocument.body) candidates.push(pageDocument.body, ...pageDocument.body.children);
  for (const node of candidates) {
    if (
      node instanceof Element &&
      (node.localName.startsWith('zenx-') || (typeof node.id === 'string' && node.id.startsWith('zenx-')))
    ) {
      continue;
    }
    for (const key of Object.keys(node)) {
      if (!key.startsWith('__reactContainer$')) continue;
      const root = readContainerFiber(node, key);
      if (root) {
        // Only cache the top-priority document root so a fallback root never shadows a later document root.
        if (node === pageDocument) reactRootCache.set(pageDocument, key);
        return root;
      }
    }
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

export type FiberFilter = 'all' | 'host' | 'function' | 'class' | 'provider' | 'root';

interface HookOptions<Props extends object, Data> {
  identify: (fiber: ReactFiber<Props>) => Match<Data> | null;
  hook: (fiber: ReactFiber<Props>, data: Data) => () => void;
  afterSync?: () => void;
  document?: Document;
  filter?: FiberFilter;
  hostId?: string | readonly string[];
  hostTestId?: string | readonly string[];
  hostTag?: string | readonly string[];
  prop?: string;
  enabled?: () => boolean;
}

export interface HostWatchOptions {
  document?: Document;
  id?: string | readonly string[];
  testId?: string | readonly string[];
  tag?: string | readonly string[];
  prop?: string;
  enabled?: () => boolean;
}

interface ScannedFibers {
  all: ReactFiber[];
  host: ReactFiber[];
  function: ReactFiber[];
  class: ReactFiber[];
  provider: ReactFiber[];
  root: ReactFiber[];
  byId: Map<string, ReactFiber[]> | null;
  byTestId: Map<string, ReactFiber[]> | null;
  byTag: Map<string, ReactFiber[]> | null;
  byProp: Map<string, ReactFiber[]> | null;
}

interface WatcherSubscription {
  filter: FiberFilter;
  hostIds?: readonly string[];
  hostTestIds?: readonly string[];
  hostTags?: readonly string[];
  prop?: string;
  enabled?: () => boolean;
  sync: (fibers: ReactFiber[]) => void;
}

const watchers = new WeakMap<Document, ReturnType<typeof createWatcher>>();
const emptyFibers: ReactFiber[] = [];
const scanStack: ReactFiber[] = [];
const watcherFrameBudgetMs = 4;
const minScanIntervalMs = 120;
const hiddenScanIntervalMs = 250;
const hiddenChunkYieldMs = 16;
const commitScanIntervalMs = 2_000;
const maxCommitDeferMs = 4_000;
const typingPauseMs = 450;

function normalizeKeys(keys: string | readonly string[] | undefined): readonly string[] | undefined {
  if (keys === undefined) return undefined;
  return typeof keys === 'string' ? [keys] : keys.length ? keys : undefined;
}

function appendIndexEntry(index: Map<string, ReactFiber[]>, key: string, fiber: ReactFiber): void {
  const bucket = index.get(key);
  if (bucket) bucket.push(fiber);
  else index.set(key, [fiber]);
}

function collectIndexedFibers(index: Map<string, ReactFiber[]> | null, keys: readonly string[]): ReactFiber[] {
  if (!index) return emptyFibers;
  if (keys.length === 1) return index.get(keys[0]!) ?? emptyFibers;
  let combined: ReactFiber[] | null = null;
  for (let i = 0; i < keys.length; i += 1) {
    const bucket = index.get(keys[i]!);
    if (!bucket?.length) continue;
    if (!combined) combined = bucket.slice();
    else combined.push(...bucket);
  }
  return combined ?? emptyFibers;
}

function getSubscriptionFibers(scanned: ScannedFibers, entry: WatcherSubscription): ReactFiber[] {
  if (entry.hostTestIds) return collectIndexedFibers(scanned.byTestId, entry.hostTestIds);
  if (entry.hostIds) return collectIndexedFibers(scanned.byId, entry.hostIds);
  if (entry.hostTags) return collectIndexedFibers(scanned.byTag, entry.hostTags);
  if (entry.prop !== undefined) return scanned.byProp?.get(entry.prop) ?? emptyFibers;
  return scanned[entry.filter];
}

export function watchReactHost(
  matches: (props: Record<string, unknown>, fiber: ReactFiber) => boolean,
  mount: (element: HTMLElement, fiber: ReactFiber) => () => void,
  documentOrOptions: Document | HostWatchOptions = document,
): () => void {
  const isOptions = !('documentElement' in documentOrOptions);
  const pageDocument = isOptions ? (documentOrOptions.document ?? document) : documentOrOptions;
  return watchReactComponents<Record<string, unknown>, HTMLElement>({
    document: pageDocument,
    filter: 'host',
    hostId: isOptions ? documentOrOptions.id : undefined,
    hostTestId: isOptions ? documentOrOptions.testId : undefined,
    hostTag: isOptions ? documentOrOptions.tag : undefined,
    prop: isOptions ? documentOrOptions.prop : undefined,
    enabled: isOptions ? documentOrOptions.enabled : undefined,
    identify: (fiber) => {
      if (typeof fiber.type !== 'string' || !fiber.memoizedProps || !matches(fiber.memoizedProps, fiber)) return null;
      return fiber.stateNode instanceof HTMLElement
        ? { key: pageDocument.location.pathname, data: fiber.stateNode }
        : null;
    },
    hook: (fiber, element) => mount(element, fiber),
  });
}

/**
 * Track overlapping mounted host elements and keep the caller attached to the latest surviving match,
 * suppressing sibling reselection during effect teardown.
 */
export function createActiveElementTracker<T extends HTMLElement>(onChange: (active: T | null) => void) {
  let disposed = false;
  let current: T | null = null;
  const matched = new Set<T>();

  const getLast = (): T | null => {
    let last: T | null = null;
    for (const item of matched) last = item;
    return last;
  };

  return {
    attach(element: T): () => void {
      matched.add(element);
      if (current !== element) {
        current = element;
        onChange(element);
      }
      return (): void => {
        matched.delete(element);
        if (current !== element) return;
        const next = disposed ? null : getLast();
        current = next;
        onChange(next);
      };
    },
    dispose(): void {
      disposed = true;
    },
  };
}

function isZenxHostTag(tagName: string | undefined): boolean {
  return tagName === 'ZENX-ROOT' || tagName === 'ZENX-CONTAINER';
}

function createWatcher(pageDocument: Document) {
  const subscribers = new Set<WatcherSubscription>();
  let frame = 0;
  let hiddenTimer = 0;
  let scheduled: (() => void) | null = null;
  let cooldownTimer = 0;
  let commitTimer = 0;
  let scanning = false;
  let pending = false;
  let lastScanAt = 0;
  let typingUntil = 0;
  let commitPendingSince = 0;
  let commitMissedWhileHidden = false;

  const cancelDeferred = (): void => {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    if (hiddenTimer) {
      window.clearTimeout(hiddenTimer);
      hiddenTimer = 0;
    }
  };
  const defer = (callback: () => void, yieldDelayMs = 0): void => {
    cancelDeferred();
    const run = (): void => {
      if (scheduled !== run) return;
      scheduled = null;
      frame = 0;
      hiddenTimer = 0;
      callback();
    };
    scheduled = run;
    // Yield via macrotasks when hidden so background tabs never spin in an unbounded microtask chain.
    if (pageDocument.hidden) hiddenTimer = window.setTimeout(run, yieldDelayMs);
    else frame = requestAnimationFrame(run);
  };
  const onVisibilityChange = (): void => {
    if (!pageDocument.hidden) {
      if (hiddenTimer && scheduled) {
        window.clearTimeout(hiddenTimer);
        hiddenTimer = 0;
        frame = requestAnimationFrame(scheduled);
      }
      if (commitMissedWhileHidden) {
        commitMissedWhileHidden = false;
        schedule();
      }
      return;
    }
    if (!frame || !scheduled) return;
    cancelAnimationFrame(frame);
    frame = 0;
    hiddenTimer = window.setTimeout(scheduled, hiddenChunkYieldMs);
  };
  const isEditableNode = (node: EventTarget | null): boolean =>
    node instanceof HTMLElement && (node.isContentEditable || node.tagName === 'INPUT' || node.tagName === 'TEXTAREA');
  const onTypingActivity = (event: Event): void => {
    if (isEditableNode(event.target)) typingUntil = performance.now() + typingPauseMs;
  };

  const synchronize = (
    scanned: ScannedFibers,
    remaining: WatcherSubscription[],
    disabled: WeakSet<WatcherSubscription>,
  ): void => {
    const deadline = performance.now() + watcherFrameBudgetMs;
    try {
      // Reconcile complete integrations, yielding between them so typing and native UI stay responsive.
      while (remaining.length && subscribers.size) {
        const entry = remaining.shift()!;
        if (subscribers.has(entry)) {
          entry.sync(disabled.has(entry) ? emptyFibers : getSubscriptionFibers(scanned, entry));
        }
        if (performance.now() >= deadline) break;
      }
    } finally {
      if (remaining.length && subscribers.size) {
        defer(() => synchronize(scanned, remaining, disabled), hiddenChunkYieldMs);
      } else {
        scanning = false;
        lastScanAt = performance.now();
        if (pending) {
          pending = false;
          schedule();
        }
      }
    }
  };

  const scan = (): void => {
    if (cooldownTimer) window.clearTimeout(cooldownTimer);
    cooldownTimer = 0;
    if (commitTimer) window.clearTimeout(commitTimer);
    commitTimer = 0;
    commitPendingSince = 0;
    commitMissedWhileHidden = false;
    const root = getReactRoot(pageDocument);
    const activeSubscribers = [...subscribers];
    const disabledSubscribers = new WeakSet<WatcherSubscription>();

    let needAll = false;
    let needHost = false;
    let needFunction = false;
    let needClass = false;
    let needProvider = false;
    let requestedIds: Set<string> | null = null;
    let requestedTestIds: Set<string> | null = null;
    let requestedTags: Set<string> | null = null;
    let requestedProps: string[] | null = null;
    let requestedPropsSet: Set<string> | null = null;

    for (let i = 0; i < activeSubscribers.length; i += 1) {
      const sub = activeSubscribers[i]!;
      if (sub.enabled && !sub.enabled()) {
        disabledSubscribers.add(sub);
        continue;
      }
      if (sub.hostTestIds) {
        requestedTestIds ??= new Set();
        for (let j = 0; j < sub.hostTestIds.length; j += 1) requestedTestIds.add(sub.hostTestIds[j]!);
      } else if (sub.hostIds) {
        requestedIds ??= new Set();
        for (let j = 0; j < sub.hostIds.length; j += 1) requestedIds.add(sub.hostIds[j]!);
      } else if (sub.hostTags) {
        requestedTags ??= new Set();
        for (let j = 0; j < sub.hostTags.length; j += 1) requestedTags.add(sub.hostTags[j]!);
      } else if (sub.prop !== undefined) {
        requestedPropsSet ??= new Set();
        if (!requestedPropsSet.has(sub.prop)) {
          requestedPropsSet.add(sub.prop);
          requestedProps ??= [];
          requestedProps.push(sub.prop);
        }
      } else if (sub.filter === 'all') needAll = true;
      else if (sub.filter === 'host') needHost = true;
      else if (sub.filter === 'function') needFunction = true;
      else if (sub.filter === 'class') needClass = true;
      else if (sub.filter === 'provider') needProvider = true;
    }

    const scanned: ScannedFibers = {
      all: needAll ? [] : emptyFibers,
      host: needHost ? [] : emptyFibers,
      function: needFunction ? [] : emptyFibers,
      class: needClass ? [] : emptyFibers,
      provider: needProvider ? [] : emptyFibers,
      root: root ? [root] : emptyFibers,
      byId: requestedIds ? new Map() : null,
      byTestId: requestedTestIds ? new Map() : null,
      byTag: requestedTags ? new Map() : null,
      byProp: requestedProps ? new Map() : null,
    };

    if (
      root &&
      (needAll ||
        needHost ||
        needFunction ||
        needClass ||
        needProvider ||
        requestedIds !== null ||
        requestedTestIds !== null ||
        requestedTags !== null ||
        requestedProps !== null)
    ) {
      scanStack.push(root);
      try {
        while (scanStack.length) {
          const fiber = scanStack.pop()!;
          if (needAll) scanned.all.push(fiber);
          const fiberType = fiber.type;
          const typeOf = typeof fiberType;
          const props = fiber.memoizedProps as Record<string, unknown> | null;

          if (typeOf === 'string') {
            if (needHost) scanned.host.push(fiber);
            if (requestedTags?.has(fiberType as string)) {
              appendIndexEntry(scanned.byTag!, fiberType as string, fiber);
            }
            if (props) {
              if (requestedTestIds) {
                const testId = props['data-testid'];
                if (typeof testId === 'string' && requestedTestIds.has(testId)) {
                  appendIndexEntry(scanned.byTestId!, testId, fiber);
                }
              }
              if (requestedIds) {
                const id = props.id;
                if (typeof id === 'string' && requestedIds.has(id)) {
                  appendIndexEntry(scanned.byId!, id, fiber);
                }
              }
            }
          } else if (typeOf === 'function') {
            if (needFunction) scanned.function.push(fiber);
            if (needClass && fiber.stateNode !== null && typeof fiber.stateNode === 'object') {
              scanned.class.push(fiber);
            }
          } else if (
            needProvider &&
            typeOf === 'object' &&
            fiberType !== null &&
            props !== null &&
            props.value != null
          ) {
            scanned.provider.push(fiber);
          }

          if (requestedProps && props) {
            for (let i = 0; i < requestedProps.length; i += 1) {
              const key = requestedProps[i]!;
              if (props[key] !== undefined) appendIndexEntry(scanned.byProp!, key, fiber);
            }
          }

          for (let child = fiber.child; child; child = child.sibling) scanStack.push(child);
        }
      } finally {
        scanStack.length = 0;
      }
    }

    scanning = true;
    synchronize(scanned, activeSubscribers, disabledSubscribers);
  };
  const schedule = (immediate = false): void => {
    if (!subscribers.size) return;
    if (scanning) {
      pending = true;
      return;
    }
    if (scheduled) return;
    if (!immediate) {
      const interval = pageDocument.hidden ? hiddenScanIntervalMs : minScanIntervalMs;
      const remaining = interval - (performance.now() - lastScanAt);
      if (remaining > 8) {
        if (!cooldownTimer) {
          cooldownTimer = window.setTimeout(() => {
            cooldownTimer = 0;
            schedule(true);
          }, Math.ceil(remaining));
        }
        return;
      }
    }
    if (cooldownTimer) {
      window.clearTimeout(cooldownTimer);
      cooldownTimer = 0;
    }
    defer(scan);
  };
  // DOM changes reveal new hosts immediately; commit-only updates yield briefly while typing with bounded deferral.
  const scheduleCommit = (retryDelay?: number): void => {
    if (pageDocument.hidden) {
      commitMissedWhileHidden = true;
      return;
    }
    if ((!scanning && scheduled) || commitTimer || cooldownTimer) return;
    const now = performance.now();
    if (!commitPendingSince) commitPendingSince = now;
    const delay = retryDelay ?? Math.max(commitScanIntervalMs, Math.ceil(typingUntil - now));
    commitTimer = window.setTimeout(() => {
      commitTimer = 0;
      if (pageDocument.hidden) {
        commitMissedWhileHidden = true;
        commitPendingSince = 0;
        return;
      }
      const fireAt = performance.now();
      const typingWait = typingUntil - fireAt;
      const remainingDefer = maxCommitDeferMs - (fireAt - commitPendingSince);
      if (typingWait > 16 && remainingDefer > 16) {
        scheduleCommit(Math.ceil(Math.min(typingWait, remainingDefer)));
        return;
      }
      commitPendingSince = 0;
      schedule();
    }, delay);
  };
  const isInsideZenxHost = (node: Node | null): boolean => {
    for (let current: Node | null = node; current; current = current.parentNode) {
      if (current instanceof Element && isZenxHostTag(current.tagName)) return true;
    }
    return false;
  };
  const isZenxFiber = (initial: ReactFiber | null): boolean => {
    let fiber = initial;
    while (fiber?.return) fiber = fiber.return;
    const container = (fiber?.stateNode as { containerInfo?: Element } | undefined)?.containerInfo;
    return isZenxHostTag(container?.tagName);
  };
  const isZenxPortalElement = (node: Node): boolean =>
    node instanceof Element &&
    (node.localName.startsWith('zenx-') ||
      (typeof node.id === 'string' && node.id.startsWith('zenx-')) ||
      isZenxFiber(getReactFiber(node)));
  const observer = new MutationObserver((records) => {
    // A deferred continuation still uses the previous snapshot.
    if (scanning ? pending : scheduled) return;
    let changed = false;
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (!target) continue;
      if (record.type === 'childList') {
        // Typing in Lexical / contentEditable inputs mutates internal text/span nodes without changing React hosts.
        if (target instanceof HTMLElement && target.isContentEditable) continue;
        if (isInsideZenxHost(target)) continue;
        let hasElement = false;
        let allZenxPortals = true;
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          hasElement = true;
          if (!isZenxPortalElement(node)) {
            allZenxPortals = false;
            break;
          }
        }
        if (allZenxPortals) {
          for (const node of record.removedNodes) {
            if (!(node instanceof Element)) continue;
            hasElement = true;
            if (!isZenxPortalElement(node)) {
              allZenxPortals = false;
              break;
            }
          }
        }
        if (hasElement && allZenxPortals) continue;
        const targetFiber = getReactFiber(target);
        if (isZenxFiber(targetFiber)) continue;
        changed = true;
        if (hasElement) {
          const controlContent =
            targetFiber?.type === 'button' &&
            findFiberParent<{ showControls?: boolean }>(
              targetFiber,
              (parent) => typeof parent.memoizedProps?.showControls === 'boolean',
              60,
            );
          if (!controlContent) {
            schedule();
            return;
          }
        }
        continue;
      }
      if (isInsideZenxHost(target)) continue;
      const targetFiber = getReactFiber(target);
      if (isZenxFiber(targetFiber)) continue;
      changed = true;
      if (
        record.type === 'attributes' &&
        (record.attributeName === 'id' ||
          record.attributeName === 'data-testid' ||
          (record.attributeName === 'data-state' && target.getAttribute('data-state') === 'open'))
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
  pageDocument.addEventListener('keydown', onTypingActivity, { capture: true, passive: true });
  pageDocument.addEventListener('input', onTypingActivity, { capture: true, passive: true });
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
    subscribe(entry: WatcherSubscription): () => void {
      subscribers.add(entry);
      schedule(true);
      return (): void => {
        subscribers.delete(entry);
        if (subscribers.size) return;
        observer.disconnect();
        pageDocument.removeEventListener('visibilitychange', onVisibilityChange);
        pageDocument.removeEventListener('keydown', onTypingActivity, true);
        pageDocument.removeEventListener('input', onTypingActivity, true);
        if (devtools?.onCommitFiberRoot === onCommit) devtools.onCommitFiberRoot = originalCommit;
        cancelDeferred();
        if (cooldownTimer) window.clearTimeout(cooldownTimer);
        if (commitTimer) window.clearTimeout(commitTimer);
        scheduled = null;
        cooldownTimer = 0;
        commitTimer = 0;
        commitPendingSince = 0;
        commitMissedWhileHidden = false;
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
  afterSync,
  document: pageDocument = document,
  filter = 'all',
  hostId,
  hostTestId,
  hostTag,
  prop,
  enabled,
}: HookOptions<Props, Data>): () => void {
  let mounted = new Map<ReactFiber, { key: string; unhook: () => void }>();
  let next = new Map<ReactFiber, { key: string; unhook: () => void }>();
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

  const unsubscribe = watcher.subscribe({
    filter,
    hostIds: normalizeKeys(hostId),
    hostTestIds: normalizeKeys(hostTestId),
    hostTags: normalizeKeys(hostTag),
    prop,
    enabled,
    sync: (fibers) => {
      if (fibers.length || mounted.size) {
        for (let i = 0; i < fibers.length; i += 1) {
          const fiber = fibers[i]!;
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
        const stale = mounted;
        mounted = next;
        next = stale;
        stale.forEach(unhook);
        stale.clear();
      }
      try {
        afterSync?.();
      } catch (error) {
        report(error);
      }
    },
  });

  return (): void => {
    unsubscribe();
    mounted.forEach(unhook);
    mounted.clear();
    next.clear();
  };
}

export function patchReactRenderer<Props extends object>(
  fiber: ReactFiber<Props>,
  wrap: (original: Render<Props>) => Render<Props>,
): () => void {
  if (typeof fiber.type !== 'function') return (): void => undefined;
  const original = fiber.type as Render<Props>;
  const alternate = fiber.alternate;
  const wrapped = wrap(original);
  fiber.type = wrapped;
  if (alternate) alternate.type = wrapped;

  return (): void => {
    if (fiber.type === wrapped) fiber.type = original;
    if (alternate?.type === wrapped) alternate.type = original;
    const currentAlternate = fiber.alternate;
    if (currentAlternate && currentAlternate !== alternate && currentAlternate.type === wrapped) {
      currentAlternate.type = original;
    }
  };
}
