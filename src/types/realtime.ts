export interface RealtimeBridgeStateMessage {
  source: 'zenx-realtime';
  sender: 'bridge';
  type: 'state';
  connected: boolean;
}

export interface RealtimeBridgeEventMessage {
  source: 'zenx-realtime';
  sender: 'bridge';
  type: 'event';
  data: string;
}

export interface RealtimeStateRequestMessage {
  source: 'zenx-realtime';
  sender: 'client';
  type: 'state-request';
}

export type RealtimeBridgeMessage = RealtimeBridgeStateMessage | RealtimeBridgeEventMessage;
export type RealtimeClientMessage = RealtimeStateRequestMessage;
