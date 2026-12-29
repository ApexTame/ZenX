export function createStoreNotifier(onError?: (error: unknown) => void) {
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    clear(): void {
      listeners.clear();
    },
    notify(): void {
      listeners.forEach((listener) => {
        try {
          listener();
        } catch (error: unknown) {
          if (!onError) throw error;
          onError(error);
        }
      });
    },
  };
}
