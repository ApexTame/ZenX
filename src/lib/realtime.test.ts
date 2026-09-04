import assert from 'node:assert/strict';
import test from 'node:test';
import { createChatMessageArbiter } from '~/lib/chatMessageArbiter';
import { getConfirmedReactChatMessage } from '~/lib/kickReactChat';
import { connectChatEvents, publishNativeChatMessages } from '~/lib/realtime';
import type { ChatConnectionStatus } from '~/types/chat';
import type { RealtimeEvent } from '~/types/events';

interface ScheduledTimeout {
  callback: () => void;
  delay: number;
  id: number;
}

const reactMessageIds = {
  first: '00000000-0000-4000-8000-000000000001',
  second: '00000000-0000-4000-8000-000000000002',
  third: '00000000-0000-4000-8000-000000000003',
  missed: '00000000-0000-4000-8000-000000000004',
  fourth: '00000000-0000-4000-8000-000000000005',
  fallbackFirst: '00000000-0000-4000-8000-000000000006',
  fallbackSecond: '00000000-0000-4000-8000-000000000007',
  confirmed: '00000000-0000-4000-8000-000000000008',
  pusher: '00000000-0000-4000-8000-000000000009',
  reply: '00000000-0000-4000-8000-000000000010',
  routeFirst: '00000000-0000-4000-8000-000000000011',
  routeSecond: '00000000-0000-4000-8000-000000000012',
};

class FakeWebSocket extends EventTarget {
  readyState = 0;
  sent: string[] = [];
  url: string;

  constructor(url: string | URL) {
    super();
    this.url = String(url);
  }

  open(): void {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }

  send(value: string): void {
    this.sent.push(value);
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
}

function createReactMessage(
  id: string,
  chatroomId: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    type: 'message',
    id: `1-${id}`,
    data: {
      id,
      chat_id: chatroomId,
      user_id: 7,
      content: id,
      type: 'message',
      metadata: { message_ref: '1788562060474' },
      sender: {
        id: 7,
        slug: 'viewer',
        username: 'Viewer',
        identity: { color: '#ffffff', badges: [], badges_v2: [] },
      },
      created_at: '2026-09-04T22:47:40Z',
      thread_parent_id: null,
      ...overrides,
    },
  };
}

test('connects directly to Kick Pusher channels and recovers disconnected sessions', (): void => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const browserEvents = new EventTarget();
  const timeouts: ScheduledTimeout[] = [];
  const sockets: FakeWebSocket[] = [];
  let nextTimeoutId = 1;
  const fakeWindow = {
    navigator: { onLine: true },
    WebSocket: class extends FakeWebSocket {
      constructor(url: string | URL) {
        super(url);
        sockets.push(this);
      }
    },
    setTimeout: (callback: TimerHandler, delay?: number): number => {
      if (typeof callback !== 'function') throw new Error('Expected a timeout callback.');
      const timeout = { callback: callback as () => void, delay: delay ?? 0, id: nextTimeoutId };
      nextTimeoutId += 1;
      timeouts.push(timeout);
      return timeout.id;
    },
    clearTimeout: (id: number): void => {
      const index = timeouts.findIndex((timeout) => timeout.id === id);
      if (index >= 0) timeouts.splice(index, 1);
    },
    addEventListener: (name: string, listener: EventListenerOrEventListenerObject): void => {
      browserEvents.addEventListener(name, listener);
    },
    removeEventListener: (name: string, listener: EventListenerOrEventListenerObject): void => {
      browserEvents.removeEventListener(name, listener);
    },
  };

  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });

  try {
    const statuses: ChatConnectionStatus[] = [];
    const events: RealtimeEvent[] = [];
    let recoveries = 0;
    const disconnect = connectChatEvents({
      chatroomId: 42,
      channelId: 24,
      initialMessageIds: [reactMessageIds.first, reactMessageIds.second],
      onEvent: (event): void => {
        events.push(event);
      },
      onConnectionChange: (status): void => {
        statuses.push(status);
      },
      onRecovery: (): void => {
        recoveries += 1;
      },
    });

    assert.deepEqual(statuses, ['connecting']);
    assert.match(sockets[0]?.url ?? '', /^wss:\/\/ws-us2\.pusher\.com\/app\//u);
    assert.equal(timeouts[0]?.delay, 5_000);

    const firstNativeMessage = createReactMessage(reactMessageIds.first, 42);
    const secondNativeMessage = createReactMessage(reactMessageIds.second, 42);
    publishNativeChatMessages([firstNativeMessage]);
    publishNativeChatMessages([firstNativeMessage, secondNativeMessage]);
    assert.deepEqual(events, []);

    const socket = sockets[0];
    assert.ok(socket);
    socket.open();
    assert.equal(statuses.at(-1), 'connecting');
    assert.deepEqual(socket.sent, []);

    socket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher:connection_established","data":"{\\"socket_id\\":\\"1.1\\"}"}',
      }),
    );
    assert.equal(socket.sent.length, 5);
    assert.equal(statuses.at(-1), 'connecting');

    socket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher_internal:subscription_succeeded","channel":"chatrooms.42.v2","data":"{}"}',
      }),
    );
    assert.equal(statuses.at(-1), 'connected');
    assert.deepEqual(timeouts, []);

    const thirdNativeMessage = createReactMessage(reactMessageIds.third, 42);
    publishNativeChatMessages([firstNativeMessage, secondNativeMessage, thirdNativeMessage]);
    assert.deepEqual(events, []);

    socket.dispatchEvent(
      new MessageEvent('message', {
        data: `{"event":"App\\\\Events\\\\ChatMessageEvent","channel":"chatrooms.42.v2","data":"{\\"id\\":\\"${reactMessageIds.pusher}\\",\\"chatroom_id\\":42}"}`,
      }),
    );
    assert.deepEqual(events, [
      { name: 'App\\Events\\ChatMessageEvent', data: { id: reactMessageIds.pusher, chatroom_id: 42 } },
    ]);
    events.length = 0;

    socket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"App\\\\Events\\\\ChatMessageEvent","channel":"chatrooms.42","data":"{\\"id\\":\\"legacy\\"}"}',
      }),
    );
    assert.deepEqual(events, []);
    assert.deepEqual(timeouts, []);

    socket.dispatchEvent(new MessageEvent('message', { data: '{"event":"pusher:ping","data":"{}"}' }));
    assert.match(socket.sent.at(-1) ?? '', /"pusher:pong"/u);
    assert.deepEqual(timeouts, []);

    const pusherCopyFromReact = createReactMessage(reactMessageIds.pusher, 42);
    const missedNativeMessage = createReactMessage(reactMessageIds.missed, 42);
    publishNativeChatMessages([thirdNativeMessage, pusherCopyFromReact, missedNativeMessage]);
    assert.deepEqual(events, []);

    socket.close();
    assert.equal(statuses.at(-1), 'reconnecting');
    assert.deepEqual(events, [
      { name: 'App\\Events\\ChatMessageEvent', data: thirdNativeMessage },
      { name: 'App\\Events\\ChatMessageEvent', data: missedNativeMessage },
    ]);
    events.length = 0;

    const fourthNativeMessage = createReactMessage(reactMessageIds.fourth, 42);
    publishNativeChatMessages([pusherCopyFromReact, missedNativeMessage, fourthNativeMessage]);
    assert.deepEqual(events, [{ name: 'App\\Events\\ChatMessageEvent', data: fourthNativeMessage }]);
    events.length = 0;

    assert.equal(
      timeouts.some(({ delay }) => delay === 1_000),
      true,
    );
    assert.equal(
      timeouts.some(({ delay }) => delay === 5_000),
      true,
    );

    disconnect();
    assert.equal(timeouts.length, 0);
    assert.equal(recoveries, 0);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('activates recovery when the v2 chat subscription fails', (): void => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const browserEvents = new EventTarget();
  const timeouts: ScheduledTimeout[] = [];
  const sockets: FakeWebSocket[] = [];
  let nextTimeoutId = 1;
  const fakeWindow = {
    navigator: { onLine: true },
    WebSocket: class extends FakeWebSocket {
      constructor(url: string | URL) {
        super(url);
        sockets.push(this);
      }
    },
    setTimeout: (callback: TimerHandler, delay?: number): number => {
      if (typeof callback !== 'function') throw new Error('Expected a timeout callback.');
      const timeout = { callback: callback as () => void, delay: delay ?? 0, id: nextTimeoutId };
      nextTimeoutId += 1;
      timeouts.push(timeout);
      return timeout.id;
    },
    clearTimeout: (id: number): void => {
      const index = timeouts.findIndex((timeout) => timeout.id === id);
      if (index >= 0) timeouts.splice(index, 1);
    },
    addEventListener: (name: string, listener: EventListenerOrEventListenerObject): void => {
      browserEvents.addEventListener(name, listener);
    },
    removeEventListener: (name: string, listener: EventListenerOrEventListenerObject): void => {
      browserEvents.removeEventListener(name, listener);
    },
  };

  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });

  try {
    const statuses: ChatConnectionStatus[] = [];
    const events: RealtimeEvent[] = [];
    const disconnect = connectChatEvents({
      chatroomId: 84,
      channelId: 48,
      initialMessageIds: [],
      onEvent: (event): void => {
        events.push(event);
      },
      onConnectionChange: (status): void => {
        statuses.push(status);
      },
      onRecovery: (): void => undefined,
    });

    const socket = sockets[0];
    assert.ok(socket);
    socket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher:subscription_error","channel":"channel.48","data":"{}"}',
      }),
    );
    assert.equal(statuses.at(-1), 'connecting');
    socket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher:subscription_error","channel":"chatrooms.84.v2","data":"{}"}',
      }),
    );
    assert.equal(statuses.at(-1), 'reconnecting');

    const firstNativeMessage = createReactMessage(reactMessageIds.fallbackFirst, 84);
    const secondNativeMessage = createReactMessage(reactMessageIds.fallbackSecond, 84);
    publishNativeChatMessages([firstNativeMessage]);
    publishNativeChatMessages([firstNativeMessage, secondNativeMessage]);
    assert.deepEqual(events, [{ name: 'App\\Events\\ChatMessageEvent', data: secondNativeMessage }]);
    assert.equal(
      timeouts.some(({ delay }) => delay === 1_000),
      true,
    );

    disconnect();
    assert.equal(timeouts.length, 0);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('waits while offline and reconnects immediately when the browser returns online', (): void => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const browserEvents = new EventTarget();
  const timeouts: ScheduledTimeout[] = [];
  const sockets: FakeWebSocket[] = [];
  let nextTimeoutId = 1;
  const network = { onLine: true };
  const fakeWindow = {
    navigator: network,
    WebSocket: class extends FakeWebSocket {
      constructor(url: string | URL) {
        super(url);
        sockets.push(this);
      }
    },
    setTimeout: (callback: TimerHandler, delay?: number): number => {
      if (typeof callback !== 'function') throw new Error('Expected a timeout callback.');
      const timeout = { callback: callback as () => void, delay: delay ?? 0, id: nextTimeoutId };
      nextTimeoutId += 1;
      timeouts.push(timeout);
      return timeout.id;
    },
    clearTimeout: (id: number): void => {
      const index = timeouts.findIndex((timeout) => timeout.id === id);
      if (index >= 0) timeouts.splice(index, 1);
    },
    addEventListener: (name: string, listener: EventListenerOrEventListenerObject): void => {
      browserEvents.addEventListener(name, listener);
    },
    removeEventListener: (name: string, listener: EventListenerOrEventListenerObject): void => {
      browserEvents.removeEventListener(name, listener);
    },
  };

  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });

  try {
    const statuses: ChatConnectionStatus[] = [];
    const disconnect = connectChatEvents({
      chatroomId: 126,
      channelId: 72,
      initialMessageIds: [],
      onEvent: (): void => undefined,
      onConnectionChange: (status): void => {
        statuses.push(status);
      },
      onRecovery: (): void => undefined,
    });

    const firstSocket = sockets[0];
    assert.ok(firstSocket);
    firstSocket.open();
    firstSocket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher:connection_established","data":"{\\"socket_id\\":\\"1.1\\"}"}',
      }),
    );
    firstSocket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher_internal:subscription_succeeded","channel":"chatrooms.126.v2","data":"{}"}',
      }),
    );
    assert.equal(statuses.at(-1), 'connected');

    network.onLine = false;
    browserEvents.dispatchEvent(new Event('offline'));
    assert.equal(firstSocket.readyState, 3);
    assert.equal(statuses.at(-1), 'reconnecting');
    assert.equal(sockets.length, 1);
    assert.equal(
      timeouts.some(({ delay }) => delay === 1_000),
      false,
    );

    network.onLine = true;
    browserEvents.dispatchEvent(new Event('online'));
    assert.equal(sockets.length, 2);
    assert.equal(sockets[1]?.readyState, 0);

    disconnect();
    browserEvents.dispatchEvent(new Event('online'));
    assert.equal(sockets.length, 2);
    assert.equal(timeouts.length, 0);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('keeps replies singular, isolates route changes, and remains stable through silent sessions', (): void => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const browserEvents = new EventTarget();
  const timeouts: ScheduledTimeout[] = [];
  const sockets: FakeWebSocket[] = [];
  let nextTimeoutId = 1;
  const fakeWindow = {
    navigator: { onLine: true },
    WebSocket: class extends FakeWebSocket {
      constructor(url: string | URL) {
        super(url);
        sockets.push(this);
      }
    },
    setTimeout: (callback: TimerHandler, delay?: number): number => {
      if (typeof callback !== 'function') throw new Error('Expected a timeout callback.');
      const timeout = { callback: callback as () => void, delay: delay ?? 0, id: nextTimeoutId };
      nextTimeoutId += 1;
      timeouts.push(timeout);
      return timeout.id;
    },
    clearTimeout: (id: number): void => {
      const index = timeouts.findIndex((timeout) => timeout.id === id);
      if (index >= 0) timeouts.splice(index, 1);
    },
    addEventListener: (name: string, listener: EventListenerOrEventListenerObject): void => {
      browserEvents.addEventListener(name, listener);
    },
    removeEventListener: (name: string, listener: EventListenerOrEventListenerObject): void => {
      browserEvents.removeEventListener(name, listener);
    },
  };

  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });

  try {
    const firstEvents: RealtimeEvent[] = [];
    const disconnectFirst = connectChatEvents({
      chatroomId: 168,
      channelId: 96,
      initialMessageIds: [],
      onEvent: (event): void => {
        firstEvents.push(event);
      },
      onConnectionChange: (): void => undefined,
      onRecovery: (): void => undefined,
    });
    const firstSocket = sockets[0];
    assert.ok(firstSocket);
    firstSocket.open();
    firstSocket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher:connection_established","data":"{\\"socket_id\\":\\"1.1\\"}"}',
      }),
    );
    firstSocket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher_internal:subscription_succeeded","channel":"chatrooms.168.v2","data":"{}"}',
      }),
    );
    firstSocket.dispatchEvent(
      new MessageEvent('message', {
        data: `{"event":"App\\\\Events\\\\ChatMessageEvent","channel":"chatrooms.168.v2","data":"{\\"id\\":\\"${reactMessageIds.reply}\\",\\"type\\":\\"reply\\"}"}`,
      }),
    );
    const confirmedReply = createReactMessage(reactMessageIds.reply, 168, {
      type: 'reply',
      thread_parent_id: reactMessageIds.routeFirst,
      metadata: {
        message_ref: '1788562060475',
        original_message: { id: reactMessageIds.routeFirst, content: 'Original message' },
        original_sender: { id: 8, username: 'OtherViewer' },
      },
    });
    publishNativeChatMessages([confirmedReply]);
    firstSocket.close();
    assert.equal(firstEvents.length, 1);
    disconnectFirst();

    const secondStatuses: ChatConnectionStatus[] = [];
    const secondEvents: RealtimeEvent[] = [];
    const disconnectSecond = connectChatEvents({
      chatroomId: 168,
      channelId: 96,
      initialMessageIds: [],
      onEvent: (event): void => {
        secondEvents.push(event);
      },
      onConnectionChange: (status): void => {
        secondStatuses.push(status);
      },
      onRecovery: (): void => undefined,
    });
    assert.deepEqual(secondStatuses, ['connecting']);
    const secondSocket = sockets[1];
    assert.ok(secondSocket);
    secondSocket.open();
    secondSocket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher:connection_established","data":"{\\"socket_id\\":\\"2.2\\"}"}',
      }),
    );
    secondSocket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"pusher_internal:subscription_succeeded","channel":"chatrooms.168.v2","data":"{}"}',
      }),
    );
    assert.deepEqual(timeouts, []);

    firstSocket.dispatchEvent(
      new MessageEvent('message', {
        data: `{"event":"App\\\\Events\\\\ChatMessageEvent","channel":"chatrooms.168.v2","data":"{\\"id\\":\\"${reactMessageIds.routeFirst}\\"}"}`,
      }),
    );
    assert.deepEqual(secondEvents, []);

    secondSocket.dispatchEvent(
      new MessageEvent('message', {
        data: `{"event":"App\\\\Events\\\\ChatMessageEvent","channel":"chatrooms.168.v2","data":"{\\"id\\":\\"${reactMessageIds.routeSecond}\\"}"}`,
      }),
    );
    assert.equal(secondEvents.length, 1);
    assert.deepEqual(timeouts, []);

    disconnectSecond();
    assert.deepEqual(timeouts, []);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('accepts each message once and evicts the oldest ID at its bound', (): void => {
  const firstChannel = createChatMessageArbiter(3, ['history']);
  const secondChannel = createChatMessageArbiter(3);

  assert.equal(firstChannel.accept('history'), false);
  assert.equal(firstChannel.accept('one'), true);
  assert.equal(firstChannel.accept('one'), false);
  assert.equal(secondChannel.accept('one'), true);
  assert.equal(firstChannel.accept('two'), true);
  assert.equal(firstChannel.accept('three'), true);
  assert.equal(firstChannel.accept('four'), true);
  assert.equal(firstChannel.accept('one'), true);
  assert.equal(firstChannel.accept('four'), false);
});

test('accepts confirmed React messages and rejects optimistic entries', (): void => {
  const confirmed = createReactMessage(reactMessageIds.confirmed, 42);
  const optimistic = createReactMessage('1788562060474', 42);
  const reply = createReactMessage(reactMessageIds.reply, 42, {
    type: 'reply',
    thread_parent_id: 'parent',
    metadata: {
      message_ref: '1788562060475',
      original_message: { id: 'parent', content: 'Original message' },
      original_sender: { id: 8, username: 'OtherViewer' },
    },
  });

  assert.equal(getConfirmedReactChatMessage(confirmed)?.id, reactMessageIds.confirmed);
  assert.equal(getConfirmedReactChatMessage(optimistic), null);
  assert.equal(getConfirmedReactChatMessage(reply)?.id, reactMessageIds.reply);
});
