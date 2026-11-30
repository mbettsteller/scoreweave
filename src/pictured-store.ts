import { createDeviceStore } from './device-store';

export function createPicturedStore(databaseName: string, storeName: string) {
  const inStore = createDeviceStore(databaseName, storeName, store => {
    store.createIndex('picture', 'picture', { unique: true });
  });
  return function inPicturedStore<T>(
    mode: IDBTransactionMode,
    useStore: (store: IDBObjectStore) => IDBRequest<T>,
  ) {
    return inStore(mode, store => {
      const request = useStore(store);
      return () => request.result;
    });
  };
}
