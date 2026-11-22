import { asRecord } from '~/common/objects';
import { getReactHost, patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import {
  createStreamCardUptimeElement,
  setStreamCardUptimeActive,
} from '~/modules/layout/stream-card-uptime/StreamCardUptime';
import type { ReactFiber } from '~/composables/UseReactHook';

interface NativeElement {
  $$typeof: symbol;
  props: Record<string, unknown>;
}

interface CardData {
  streamId: string;
  startedAt: number;
}

function isNativeElement(value: unknown): value is NativeElement {
  const element = asRecord(value);
  return typeof element?.$$typeof === 'symbol' && Boolean(asRecord(element.props));
}

function findCardData(fiber: ReactFiber): { key: string; data: CardData } | null {
  if (typeof fiber.type !== 'function') return null;
  const stream = asRecord(asRecord(fiber.memoizedProps)?.livestream);
  const source = asRecord(asRecord(fiber.return?.memoizedProps)?.livestream);
  if (stream?.id == null || source?.id == null || String(stream.id) !== String(source.id)) return null;
  if (typeof asRecord(stream.channel)?.slug !== 'string' || typeof source.start_time !== 'string') return null;
  const startedAt = Date.parse(source.start_time);
  if (!Number.isFinite(startedAt) || startedAt > Date.now()) return null;

  const streamId = String(stream.id);
  return { key: `${streamId}:${startedAt}`, data: { streamId, startedAt } };
}

function insertBadge(element: unknown, startedAt: number): unknown {
  if (!isNativeElement(element) || !Array.isArray(element.props.children)) return element;
  const children = element.props.children as unknown[];
  const index = children.findIndex((child) => {
    if (!isNativeElement(child)) return false;
    return typeof child.props.href === 'string' && 'src' in child.props && 'alt' in child.props;
  });
  if (index < 0) return element;

  const thumbnail = children[index] as NativeElement;
  const thumbnailChildren = Array.isArray(thumbnail.props.children)
    ? thumbnail.props.children
    : [thumbnail.props.children];
  const nextChildren = [...children];
  nextChildren[index] = {
    ...thumbnail,
    props: {
      ...thumbnail.props,
      children: [...thumbnailChildren, createStreamCardUptimeElement(element.$$typeof, startedAt)],
    },
  };
  return { ...element, props: { ...element.props, children: nextChildren } };
}

function refreshCard(fiber: ReactFiber): void {
  const props = asRecord(fiber.child?.memoizedProps);
  const enter = props?.onMouseEnter;
  const leave = props?.onMouseLeave;
  if (typeof enter !== 'function' || typeof leave !== 'function') return;

  // Kick's hover handlers schedule one render while keeping the existing hover state.
  const card = getReactHost(fiber);
  if (card?.matches(':hover') || card?.contains(document.activeElement)) {
    leave();
    enter();
  } else {
    enter();
    leave();
  }
}

export function mountStreamCardUptime(): () => void {
  setStreamCardUptimeActive(true);
  const unhook = watchReactComponents({
    identify: findCardData,
    hook: (fiber, { streamId, startedAt }): (() => void) => {
      const restore = patchReactRenderer(fiber, (original) => {
        return function zenxStreamCardRenderer(this: unknown, props): unknown {
          const nativeElement = original.call(this, props);
          return String(asRecord(asRecord(props)?.livestream)?.id) === streamId
            ? insertBadge(nativeElement, startedAt)
            : nativeElement;
        };
      });
      refreshCard(fiber);
      return restore;
    },
  });

  return (): void => {
    unhook();
    setStreamCardUptimeActive(false);
  };
}
