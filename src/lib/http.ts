export class HttpError extends Error {
  readonly status: number;
  readonly retryAfterMs: number | null;

  constructor(status: number, label = 'Request failed', retryAfterMs: number | null = null) {
    super(`${label} (${status}).`);
    this.name = 'HttpError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export function parseRetryAfterMs(header: string | null, maxMs = 10_000): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(maxMs, Math.round(seconds * 1_000));
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.min(maxMs, Math.max(0, at - Date.now())) : null;
}

export function withTimeoutSignal(timeoutMs: number, signal?: AbortSignal | null): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', abort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', abort);
        reject(error);
      },
    );
  });
}

export function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export function mergeHeaders(base: Record<string, string>, extra?: HeadersInit): Headers {
  const headers = new Headers(base);
  if (extra) {
    new Headers(extra).forEach((value, key) => headers.set(key, value));
  }
  return headers;
}

export interface FetchRequestOptions {
  method?: string;
  headers?: HeadersInit;
  body?: BodyInit;
  json?: unknown;
  credentials?: RequestCredentials;
  cache?: RequestCache;
  priority?: RequestPriority;
  signal?: AbortSignal | null;
  timeoutMs?: number;
  errorLabel?: string;
  request?: typeof fetch;
}

export interface FetchJsonOptions extends FetchRequestOptions {
  allowStatuses?: readonly number[];
}

function buildRequestInit(options: FetchRequestOptions): RequestInit {
  const baseHeaders: Record<string, string> = { Accept: 'application/json' };
  const hasJson = options.json !== undefined;
  if (hasJson) baseHeaders['Content-Type'] = 'application/json';

  const signal =
    options.timeoutMs !== undefined
      ? withTimeoutSignal(options.timeoutMs, options.signal)
      : (options.signal ?? undefined);

  return {
    method: options.method,
    credentials: options.credentials,
    cache: options.cache,
    priority: options.priority,
    headers: mergeHeaders(baseHeaders, options.headers),
    body: hasJson ? JSON.stringify(options.json) : options.body,
    signal,
  };
}

export async function fetchResponse(url: string | URL, options: FetchRequestOptions = {}): Promise<Response> {
  const fetcher = options.request ?? fetch;
  const response = await fetcher(url, buildRequestInit(options));
  if (!response.ok) {
    throw new HttpError(
      response.status,
      options.errorLabel ?? 'Request failed',
      parseRetryAfterMs(response.headers.get('Retry-After')),
    );
  }
  return response;
}

export async function fetchJson(url: string | URL, options: FetchJsonOptions = {}): Promise<unknown> {
  const fetcher = options.request ?? fetch;
  const response = await fetcher(url, buildRequestInit(options));
  if (options.allowStatuses?.includes(response.status)) return null;
  if (!response.ok) {
    throw new HttpError(
      response.status,
      options.errorLabel ?? 'Request failed',
      parseRetryAfterMs(response.headers.get('Retry-After')),
    );
  }
  return response.json();
}

export interface PromiseCacheOptions<Value> {
  limit: number;
  ttlMs?: number;
  shouldCache?: (value: Value) => boolean;
}

export interface PromiseCache<Key, Value> {
  getOrLoad: (key: Key, load: () => Promise<Value>, signal?: AbortSignal) => Promise<Value>;
  delete: (key: Key) => void;
  clear: () => void;
}

export function createPromiseCache<Key, Value>({
  limit,
  ttlMs,
  shouldCache,
}: PromiseCacheOptions<Value>): PromiseCache<Key, Value> {
  const entries = new Map<Key, { expiresAt: number | null; promise: Promise<Value> }>();

  const prune = (now: number): void => {
    if (ttlMs !== undefined) {
      for (const [key, entry] of entries) {
        if (entry.expiresAt !== null && entry.expiresAt <= now) entries.delete(key);
      }
    }
    while (entries.size >= limit) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  };

  return {
    getOrLoad(key, load, signal): Promise<Value> {
      signal?.throwIfAborted();
      const now = Date.now();
      const cached = entries.get(key);
      if (cached && (cached.expiresAt === null || cached.expiresAt > now)) {
        return raceAbort(cached.promise, signal);
      }
      if (cached) entries.delete(key);

      prune(now);

      const promise = load().then(
        (value) => {
          if (shouldCache && !shouldCache(value) && entries.get(key)?.promise === promise) {
            entries.delete(key);
          }
          return value;
        },
        (error: unknown): never => {
          if (entries.get(key)?.promise === promise) entries.delete(key);
          throw error;
        },
      );

      entries.set(key, { expiresAt: ttlMs !== undefined ? now + ttlMs : null, promise });
      return raceAbort(promise, signal);
    },

    delete(key): void {
      entries.delete(key);
    },

    clear(): void {
      entries.clear();
    },
  };
}
