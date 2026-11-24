import { createChatSearchIndex, runChatSearchWorker } from '~/modules/chat/chat-search/core/searchIndex';
import type { SearchResults, SearchSyncRequest } from '~/modules/chat/chat-search/core/searchTypes';

const WorkerWatchdogMs = 8_000;

interface WorkerCallbacks {
  onResult: (results: SearchResults) => void;
  onError: () => void;
}

/** Single-flight Blob Web Worker transport with timeout watchdog. */
export class SearchWorkerClient {
  private worker: Worker | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  private readonly callbacks: WorkerCallbacks;

  constructor(callbacks: WorkerCallbacks) {
    this.callbacks = callbacks;
  }

  get alive(): boolean {
    return this.worker !== null;
  }

  get inFlight(): boolean {
    return this.busy;
  }

  send(request: SearchSyncRequest): boolean {
    if (this.busy) return false;
    try {
      this.ensureWorker();
      this.busy = true;
      this.watchdog = setTimeout(() => this.fail(), WorkerWatchdogMs);
      this.worker?.postMessage(request);
      return true;
    } catch {
      this.fail();
      return false;
    }
  }

  terminate(): void {
    this.clearWatchdog();
    this.worker?.terminate();
    this.worker = null;
    this.busy = false;
  }

  private ensureWorker(): void {
    if (this.worker) return;
    const source = `(${runChatSearchWorker.toString()})(${createChatSearchIndex.toString()});`;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    try {
      this.worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }

    this.worker.onmessage = (event: MessageEvent<SearchResults>): void => {
      this.clearWatchdog();
      this.busy = false;
      this.callbacks.onResult(event.data);
    };
    this.worker.onerror = (): void => this.fail();
  }

  private fail(): void {
    this.terminate();
    this.callbacks.onError();
  }

  private clearWatchdog(): void {
    if (!this.watchdog) return;
    clearTimeout(this.watchdog);
    this.watchdog = null;
  }
}
