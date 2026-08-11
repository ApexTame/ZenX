export interface ChatPerformanceSettings {
  catchUpDuration: number;
  messageDelay: number;
  historyLimit: number;
}

type ChatPerformanceListener = () => void;

const listeners = new Set<ChatPerformanceListener>();
let snapshot: ChatPerformanceSettings = {
  catchUpDuration: 0,
  messageDelay: 250,
  historyLimit: 150,
};

function updateSnapshot(settings: ChatPerformanceSettings): void {
  if (
    snapshot.catchUpDuration === settings.catchUpDuration &&
    snapshot.messageDelay === settings.messageDelay &&
    snapshot.historyLimit === settings.historyLimit
  ) {
    return;
  }

  snapshot = settings;
  listeners.forEach((listener) => listener());
}

export function getChatPerformanceSettings(): ChatPerformanceSettings {
  return snapshot;
}

export function setChatCatchUpDuration(duration: number): void {
  const catchUpDuration = Math.min(1_000, Math.max(0, duration));
  updateSnapshot({ ...snapshot, catchUpDuration });
}

export function setChatMessageDelay(delay: number): void {
  const messageDelay = Math.min(1_000, Math.max(0, delay));
  updateSnapshot({ ...snapshot, messageDelay });
}

export function setChatHistoryLimit(limit: number): void {
  const historyLimit = Math.min(1_000, Math.max(50, Math.round(limit)));
  updateSnapshot({ ...snapshot, historyLimit });
}

export function subscribeChatPerformance(listener: ChatPerformanceListener): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}
