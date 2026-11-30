export function createDeviceStore(
  databaseName: string,
  storeName: string,
  configure?: (store: IDBObjectStore) => void,
) {
  let storage: Promise<IDBDatabase> | undefined;

  function open() {
    return storage ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(storeName, { keyPath: 'id', autoIncrement: true });
        configure?.(store);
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
    useStore: (store: IDBObjectStore) => () => T,
  ) {
    const database = await open();
    return new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      transaction.onabort = () => reject(transaction.error);
      const result = useStore(transaction.objectStore(storeName));
      transaction.oncomplete = () => {
        try {
          resolve(result());
        } catch (error) {
          reject(error);
        }
      };
    });
  };
}
