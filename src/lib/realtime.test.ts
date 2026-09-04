import assert from 'node:assert/strict';
import test from 'node:test';
import { connectChatEvents, interceptNativeRealtimeEvents } from '~/lib/realtime';
import type { ChatConnectionStatus } from '~/types/chat';
import type { RealtimeEvent } from '~/types/events';

interface ScheduledTimeout {
  callback: () => void;
  delay: number;
  id: number;
}

class FakeWebSocket extends EventTarget {
  url: string;

  constructor(url: string | URL) {
    super();
    this.url = String(url);
  }

  close(): void {
    this.dispatchEvent(new Event('close'));
  }
}

test('captures Kick realtime events and recovers while its socket is unavailable', (): void => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const timeouts: ScheduledTimeout[] = [];
  let nextTimeoutId = 1;
  const fakeWindow = {
    WebSocket: FakeWebSocket,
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
    interceptNativeRealtimeEvents();
    const statuses: ChatConnectionStatus[] = [];
    const events: RealtimeEvent[] = [];
    let recoveries = 0;
    const disconnect = connectChatEvents({
      chatroomId: 42,
      channelId: 24,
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
    assert.equal(timeouts[0]?.delay, 5_000);
    timeouts.shift()?.callback();
    assert.equal(recoveries, 1);
    assert.equal(statuses.at(-1), 'reconnecting');

    const socket = new fakeWindow.WebSocket('wss://ws-us2.pusher.com/app/example');
    socket.dispatchEvent(new Event('open'));
    assert.equal(statuses.at(-1), 'connected');
    assert.equal(recoveries, 2);

    socket.dispatchEvent(
      new MessageEvent('message', {
        data: '{"event":"App\\\\Events\\\\ChatMessageEvent","channel":"chatrooms.42.v2","data":"{\\"id\\":\\"one\\"}"}',
      }),
    );
    assert.deepEqual(events, [{ name: 'App\\Events\\ChatMessageEvent', data: { id: 'one' } }]);

    socket.close();
    assert.equal(statuses.at(-1), 'reconnecting');
    disconnect();
    assert.equal(timeouts.length, 0);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
