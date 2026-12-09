import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { findFiberParent, watchReactComponents } from '~/composables/UseReactHook';

type SendMessage = (message: unknown, ...arguments_: unknown[]) => unknown;

interface SendObserver {
  options: Record<string, unknown> & { mutationFn: SendMessage };
  setOptions: (options: Record<string, unknown>) => void;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const encoder = new TextEncoder();
let sequence = 0;

function addDuplicateMessageMarker(content: string, identifier: number): string {
  if (!content.trim() || content.trimStart().startsWith('/')) return content;
  const marker = identifier.toString(2).replace(/0/gu, '\u200B').replace(/1/gu, '\u2060');
  const marked = `${content} ${marker}`;
  if (encoder.encode(marked).length > 2_048) return content;
  if (marked.length > 500 && [...graphemes.segment(marked)].length > 500) return content;
  return marked;
}

export function startAllowDuplicateMessages(pageDocument: Document = document): () => void {
  const known = new WeakSet<SendObserver>();
  const checkedMutationFns = new WeakMap<SendMessage, boolean>();
  const previousMessages = new WeakMap<HTMLElement, string>();
  const isSendMutation = (fn: SendMessage): boolean => {
    const cached = checkedMutationFns.get(fn);
    if (cached !== undefined) return cached;
    const matched = String(fn).includes('/api/v2/messages/send/');
    checkedMutationFns.set(fn, matched);
    return matched;
  };
  return watchReactComponents<object, { observers: SendObserver[]; chat: HTMLElement }>({
    document: pageDocument,
    filter: 'function',
    enabled: () =>
      getKickRoute(pageDocument.location.pathname, pageDocument.location.search, pageDocument.location.hostname)
        .kind !== 'unknown',
    identify: (fiber) => {
      if (typeof fiber.type !== 'function') return null;
      const observers: SendObserver[] = [];
      for (let hook = fiber.memoizedState; hook; hook = hook.next) {
        const candidate = asRecord(hook.memoizedState);
        const options = asRecord(candidate?.options);
        if (typeof candidate?.setOptions !== 'function' || typeof options?.mutationFn !== 'function') continue;
        const observer = candidate as unknown as SendObserver;
        // Kick supplies no mutation key for sends. Identify its native request callback once per function.
        if (known.has(observer) || isSendMutation(options.mutationFn as SendMessage)) observers.push(observer);
      }
      if (!observers.length) return null;
      const chat = findFiberParent<{ id?: string }>(
        fiber,
        (parent) => parent.memoizedProps?.id === 'channel-chatroom' || parent.memoizedProps?.id === 'chatroom',
        80,
      );
      if (!(chat?.stateNode instanceof HTMLElement)) return null;
      return { key: pageDocument.location.pathname, data: { observers, chat: chat.stateNode } };
    },
    hook: (_fiber, { observers, chat }) => {
      const markDuplicate = (content: string): string => {
        if (!content.trim() || content.trimStart().startsWith('/')) return content;
        const previous = previousMessages.get(chat);
        previousMessages.set(chat, content);
        return previous === content ? addDuplicateMessageMarker(content, ++sequence) : content;
      };
      const restores = observers.map((observer) => {
        known.add(observer);
        const restore = patchSendObserver(observer, markDuplicate);
        return (): void => {
          restore();
          known.delete(observer);
        };
      });
      return (): void => restores.forEach((restore) => restore());
    },
  });
}

function patchSendObserver(observer: SendObserver, markDuplicate: (content: string) => string): () => void {
  const originalSetOptions = observer.setOptions;
  const descriptor = Object.getOwnPropertyDescriptor(observer, 'setOptions');
  const wrappers = new WeakMap<SendMessage, SendMessage>();
  const originals = new WeakMap<SendMessage, SendMessage>();
  let active = true;
  const setOptions = (options: Record<string, unknown>): void => {
    const original = options.mutationFn;
    if (typeof original !== 'function' || originals.has(original as SendMessage)) {
      originalSetOptions.call(observer, options);
      return;
    }
    const send = original as SendMessage;
    let wrapped = wrappers.get(send);
    if (!wrapped) {
      wrapped = function (this: unknown, message: unknown, ...arguments_: unknown[]): unknown {
        const payload = asRecord(message);
        const content = payload?.content;
        if (!active || typeof content !== 'string' || !['message', 'reply'].includes(String(payload?.type)))
          return send.call(this, message, ...arguments_);
        const marked = markDuplicate(content);
        return send.call(this, marked === content ? message : { ...payload, content: marked }, ...arguments_);
      };
      wrappers.set(send, wrapped);
      originals.set(wrapped, send);
    }
    originalSetOptions.call(observer, { ...options, mutationFn: wrapped });
  };
  observer.setOptions = setOptions;
  setOptions(observer.options);
  return (): void => {
    active = false;
    if (observer.setOptions === setOptions) {
      if (descriptor) Object.defineProperty(observer, 'setOptions', descriptor);
      else Reflect.deleteProperty(observer, 'setOptions');
    }
    const original = originals.get(observer.options.mutationFn);
    if (original) observer.setOptions({ ...observer.options, mutationFn: original });
  };
}
