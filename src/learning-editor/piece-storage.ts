import { createDeviceStore } from '../device-store';

export type KeptPiece = { id: number; name: string; code: string };
export type KeepPieceResult = { entries: KeptPiece[]; id?: number; merged: boolean };

export const pieceLimit = 12;

const inPieceStore = createDeviceStore('scoreweave-pieces', 'pieces');

export function listPieces() {
  return inPieceStore('readonly', store => {
    const request: IDBRequest<KeptPiece[]> = store.getAll();
    return () => request.result;
  });
}

// Identical code merges into the piece that already holds it. At the cap, nothing is added and no id comes back.
export function keepPiece(name: (entries: KeptPiece[]) => string, code: string) {
  return inPieceStore<KeepPieceResult>('readwrite', store => {
    const request: IDBRequest<KeptPiece[]> = store.getAll();
    let id: number | undefined;
    let merged = false;
    request.onsuccess = () => {
      const entries = request.result;
      const existing = entries.find(entry => entry.code === code);
      if (existing) {
        id = existing.id;
        merged = true;
      } else if (entries.length < pieceLimit) {
        const piece = { name: name(entries), code };
        const add = store.add(piece);
        add.onsuccess = () => {
          id = Number(add.result);
          entries.push({ id, ...piece });
        };
      }
    };
    return () => ({ entries: request.result, id, merged });
  });
}

export function renamePiece(id: number, name: string) {
  return inPieceStore('readwrite', store => {
    const request: IDBRequest<KeptPiece | undefined> = store.get(id);
    request.onsuccess = () => {
      if (request.result) store.put({ ...request.result, name });
    };
    return () => {
      if (!request.result) throw new Error('Kept piece no longer exists');
    };
  });
}

export function deletePiece(id: number) {
  return inPieceStore('readwrite', store => {
    const request = store.delete(id);
    return () => request.result;
  });
}
