// Initial discovery and several React providers can all reference the same store.
export function createProviderSubscriptions<Store extends object>(attach: (store: Store) => () => void) {
  const entries = new WeakMap<object, { store: Store; users: number; dispose: () => void }>();

  function retain(store: Store): () => void {
    let entry = entries.get(store);
    if (!entry) {
      entry = { store, users: 0, dispose: attach(store) };
      entries.set(store, entry);
    }
    entry.users++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--entry.users > 0) return;
      entries.delete(store);
      entry.dispose();
    };
  }

  return { retain, get: (value: object) => entries.get(value)?.store };
}
