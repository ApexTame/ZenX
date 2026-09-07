export interface KickMessageListProps extends Record<string, unknown> {
  messages?: unknown[];
}

export type KickRenderFunction = (props: KickMessageListProps, ref?: unknown) => unknown;
export type ChatSurfaceRef = (element: Element | null) => void;

interface RuntimeElement {
  $$typeof: symbol;
  type: string;
  key: null;
  ref: ChatSurfaceRef;
  props: Record<string, unknown>;
}

interface ReactElementLike extends Record<string, unknown> {
  props: Record<string, unknown>;
}

interface ReplacementResult {
  node: unknown;
  replaced: boolean;
}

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
    key: null,
    ref,
    props: { ref },
  };
}

function isReactElement(value: unknown): value is ReactElementLike {
  return isRecord(value) && '$$typeof' in value && isRecord(value.props);
}

function isNativeMessageList(element: ReactElementLike): boolean {
  const className = element.props.className;
  if (typeof className !== 'string') return false;
  const classes = new Set(className.split(/\s+/u));
  return classes.has('no-scrollbar') && classes.has('relative');
}

function replaceNode(value: unknown, surface: RuntimeElement): ReplacementResult {
  if (!isReactElement(value)) return { node: value, replaced: false };
  if (isNativeMessageList(value)) return { node: surface, replaced: true };

  const children = replaceKickMessageList(value.props.children, surface);
  if (!children.replaced && value.props.id !== 'chatroom-messages') return { node: value, replaced: false };

  return {
    node: { ...value, props: { ...value.props, children: children.replaced ? children.node : surface } },
    replaced: true,
  };
}

export function replaceKickMessageList(children: unknown, surface: RuntimeElement): ReplacementResult {
  if (!Array.isArray(children)) return replaceNode(children, surface);

  let replaced = false;
  const nodes = children.map((child) => {
    const result = replaceNode(child, surface);
    replaced ||= result.replaced;
    return result.node;
  });
  return { node: replaced ? nodes : children, replaced };
}
