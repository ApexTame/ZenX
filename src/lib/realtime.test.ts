import assert from 'node:assert/strict';
import test from 'node:test';
import { connectChatEvents } from '~/lib/realtime';
import type { ChatConnectionStatus } from '~/types/chat';

interface ScheduledTimeout {
  callback: () => void;
  delay: number;
  id: number;
}

test('recovers chat history when the realtime bridge starts late', (): void => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const timeouts: ScheduledTimeout[] = [];
  const messages: unknown[] = [];
  const messageListeners: Array<(event: MessageEvent<unknown>) => void> = [];
  let nextTimeoutId = 1;

  const fakeWindow = {
    location: { origin: 'https://kick.com' },
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject): void => {
      if (typeof listener === 'function') {
        messageListeners.push(listener as (event: MessageEvent<unknown>) => void);
      }
    },
    postMessage: (message: unknown): void => {
      messages.push(message);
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
  };

  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });

  try {
    const statuses: ChatConnectionStatus[] = [];
    let recoveries = 0;
    const disconnect = connectChatEvents({
      chatroomId: 42,
      channelId: 24,
      onEvent: (): void => undefined,
      onConnectionChange: (status): void => {
        statuses.push(status);
      },
      onRecovery: (): void => {
        recoveries += 1;
      },
    });

    assert.deepEqual(statuses, ['connecting']);
    assert.equal(timeouts[0]?.delay, 5_000);
    assert.equal(messages.length, 1);

    timeouts.shift()?.callback();
    assert.equal(recoveries, 1);
    assert.equal(statuses.at(-1), 'reconnecting');
    assert.equal(timeouts[0]?.delay, 10_000);

    const listener = messageListeners[0];
    assert.ok(listener);
    listener({
      source: fakeWindow,
      origin: fakeWindow.location.origin,
      data: { source: 'zenx-realtime', sender: 'bridge', type: 'state', connected: true },
    } as unknown as MessageEvent<unknown>);

    assert.equal(statuses.at(-1), 'connected');
    assert.equal(recoveries, 2);
    assert.equal(timeouts.length, 0);
    disconnect();
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
