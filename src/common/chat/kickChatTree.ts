export interface KickMessageListProps extends Record<string, unknown> {
  messages?: unknown[];
  children?: (message: unknown) => unknown;
}

export interface KickVodChatProps extends Record<string, unknown> {
  channelSlug: string;
  startedAt: string;
}

export type KickRenderFunction = (props: KickMessageListProps, ref?: unknown) => unknown;
export type KickVodRenderFunction = (props: KickVodChatProps) => unknown;
export type ChatSurfaceRef = (element: Element | null) => void;

interface RuntimeElement {
  $$typeof: symbol;
  type: unknown;
  key: string;
  ref: unknown;
  props: Record<string, unknown>;
}

interface ReactElementLike extends Record<string, unknown> {
  props: Record<string, unknown>;
}

interface ReplacementResult {
  node: unknown;
  replaced: boolean;
}

interface ReactClassUpdater {
  enqueueSetState: (
    instance: NativeThreadBridge,
    state: NativeThreadBridgeState,
    callback?: (() => void) | null,
    callerName?: string,
  ) => void;
}

interface NativeThreadBridgeProps {
  symbol: symbol;
  renderMessage: (message: unknown) => unknown;
}

interface NativeThreadBridgeState {
  request: ThreadActionRequest | null;
}

interface ThreadActionRequest {
  message: unknown;
  scheduled: boolean;
  complete: () => void;
}

export interface NativeThreadBridgeHandle {
  open: (message: unknown) => void;
}

export type NativeThreadBridgeRef = (bridge: NativeThreadBridgeHandle | null) => void;

const defaultReactElementSymbol = Symbol.for('react.transitional.element');

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isKickMessage(value: unknown): boolean {
  const record = isRecord(value) ? value : null;
  const message = record && isRecord(record.data) ? record.data : null;
  return Boolean(message && typeof message.content === 'string' && isRecord(message.sender));
}

export function isKickMessageListProps(value: unknown): value is KickMessageListProps {
  if (!isRecord(value) || !Array.isArray(value.messages)) return false;
  return value.messages.some(isKickMessage) || 'dynamicWidth' in value || 'overscanCount' in value;
}

export function isKickVodChatProps(value: unknown): value is KickVodChatProps {
  return isRecord(value) && typeof value.channelSlug === 'string' && typeof value.startedAt === 'string';
}

export function findReactElementSymbol(value: unknown): symbol {
  if (isRecord(value) && typeof value.$$typeof === 'symbol') return value.$$typeof;
  if (!Array.isArray(value)) return defaultReactElementSymbol;

  for (const child of value) {
    const symbol = findReactElementSymbol(child);
    if (symbol !== defaultReactElementSymbol) return symbol;
  }
  return defaultReactElementSymbol;
}

export function createChatSurfaceElement(symbol: symbol, ref: ChatSurfaceRef): RuntimeElement {
  return {
    $$typeof: symbol,
    type: 'zenx-container',
    key: 'zenx-chat',
    ref,
    props: {
      ref,
      style: {
        contain: 'strict',
        display: 'flex',
        flexDirection: 'column',
        inset: 0,
        minHeight: 0,
        overflow: 'hidden',
        position: 'absolute',
        width: '100%',
      },
    },
  };
}

export function createVodChatElements(nativeElement: unknown, symbol: symbol, ref: ChatSurfaceRef): unknown[] {
  const surface = createChatSurfaceElement(symbol, ref);
  if (!isReactElement(nativeElement)) return [surface];

  const style = isRecord(nativeElement.props.style) ? nativeElement.props.style : {};
  const nativeBridge = {
    ...nativeElement,
    key: 'zenx-native-chat-bridge',
    props: { ...nativeElement.props, style: { ...style, display: 'none' } },
  };
  return [nativeBridge, surface];
}

function getComponentRender(value: unknown): ((props: Record<string, unknown>, ref?: unknown) => unknown) | null {
  if (typeof value === 'function') return value as (props: Record<string, unknown>, ref?: unknown) => unknown;
  if (!isRecord(value)) return null;
  if (typeof value.type === 'function') {
    return value.type as (props: Record<string, unknown>, ref?: unknown) => unknown;
  }
  if (typeof value.render === 'function') {
    return value.render as (props: Record<string, unknown>, ref?: unknown) => unknown;
  }
  return null;
}

function findThreadAction(value: unknown): (() => void) | null {
  if (Array.isArray(value)) {
    for (const child of value) {
      const action = findThreadAction(child);
      if (action) return action;
    }
    return null;
  }
  if (!isReactElement(value)) return null;

  const { onClick, originalMessageId, originalSenderUsername } = value.props;
  if (
    typeof onClick === 'function' &&
    typeof originalMessageId === 'string' &&
    typeof originalSenderUsername === 'string'
  ) {
    return onClick as () => void;
  }
  return findThreadAction(value.props.children);
}

function NativeThreadAction({
  request,
  renderMessage,
}: NativeThreadBridgeProps & {
  request: ThreadActionRequest;
}): null {
  let action: (() => void) | null = null;
  try {
    const messageElement = renderMessage(request.message);
    if (!isReactElement(messageElement)) return null;

    const renderEntry = getComponentRender(messageElement.type);
    const entryElement = renderEntry?.({ ...messageElement.props, withoutOpenThread: false });
    if (!isReactElement(entryElement)) return null;

    const renderReply = getComponentRender(entryElement.type);
    action = findThreadAction(renderReply?.(entryElement.props));
  } finally {
    if (!request.scheduled) {
      request.scheduled = true;
      queueMicrotask((): void => {
        try {
          action?.();
        } finally {
          request.complete();
        }
      });
    }
  }
  return null;
}

class NativeThreadBridge {
  props: NativeThreadBridgeProps;
  state: NativeThreadBridgeState = { request: null };
  context: unknown;
  refs: Record<string, unknown> = {};
  private updater: ReactClassUpdater;

  constructor(props: NativeThreadBridgeProps, context: unknown, updater: ReactClassUpdater) {
    this.props = props;
    this.context = context;
    this.updater = updater;
  }

  open(message: unknown): void {
    const request: ThreadActionRequest = {
      message,
      scheduled: false,
      complete: (): void => this.update({ request: null }),
    };
    this.update({ request });
  }

  render(): RuntimeElement | null {
    const { request } = this.state;
    if (!request) return null;
    return {
      $$typeof: this.props.symbol,
      type: NativeThreadAction,
      key: 'zenx-thread-action',
      ref: null,
      props: { request, renderMessage: this.props.renderMessage },
    };
  }

  private update(state: NativeThreadBridgeState): void {
    this.updater.enqueueSetState(this, state, null, 'NativeThreadBridge');
  }
}

Reflect.set(NativeThreadBridge.prototype, 'isReactComponent', {});

export function createNativeThreadBridgeElement(
  symbol: symbol,
  renderMessage: (message: unknown) => unknown,
  ref: NativeThreadBridgeRef,
): RuntimeElement {
  return {
    $$typeof: symbol,
    type: NativeThreadBridge,
    key: 'zenx-thread-bridge',
    ref,
    props: { symbol, renderMessage, ref },
  };
}

function isReactElement(value: unknown): value is ReactElementLike {
  return isRecord(value) && '$$typeof' in value && isRecord(value.props);
}

const strippedNativeChatHandlers = [
  'onScroll',
  'onWheel',
  'onMouseOver',
  'onMouseOut',
  'onMouseEnter',
  'onMouseLeave',
  'onTouchStart',
  'onTouchEnd',
  'onTouchCancel',
] as const;

function replaceNode(value: unknown, replacements: RuntimeElement[]): ReplacementResult {
  if (!isReactElement(value)) return { node: value, replaced: false };

  const children = replaceKickMessageList(value.props.children, replacements);
  if (!children.replaced && value.props.id !== 'chatroom-messages') return { node: value, replaced: false };

  const nextProps: Record<string, unknown> = {
    ...value.props,
    children: children.replaced ? children.node : replacements,
  };
  if (!children.replaced && value.props.id === 'chatroom-messages') {
    for (const handler of strippedNativeChatHandlers) delete nextProps[handler];
  }

  return {
    node: { ...value, props: nextProps },
    replaced: true,
  };
}

export function replaceKickMessageList(children: unknown, replacements: RuntimeElement[]): ReplacementResult {
  if (!Array.isArray(children)) return replaceNode(children, replacements);

  let replaced = false;
  const nodes = children.map((child) => {
    const result = replaceNode(child, replacements);
    replaced ||= result.replaced;
    return result.node;
  });
  return { node: replaced ? nodes : children, replaced };
}
