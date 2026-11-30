export function createPicturedStore(databaseName: string, storeName: string) {
  let storage: Promise<IDBDatabase> | undefined;

  function open() {
    return storage ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(storeName, { keyPath: 'id', autoIncrement: true });
        store.createIndex('picture', 'picture', { unique: true });
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          storage = undefined;
        };
        database.onclose = () => { storage = undefined; };
        resolve(database);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      storage = undefined;
      throw error;
    });
  }

  return async function inStore<T>(
    mode: IDBTransactionMode,
    useStore: (store: IDBObjectStore) => IDBRequest<T>,
  ) {
    const database = await open();
    return new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = useStore(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  }
}
