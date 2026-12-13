/**
 * Opt-in "remember on this device" storage (docs/privacy.md).
 *
 * The only thing ever stored is the current pack as `.hasta` text, exactly what an
 * export would write, plus whether it has been exported. There is no separate "opt-in"
 * record: if anything is stored, the person opted in, so turning the setting off and
 * "forget everything" are the same operation (`clear`).
 *
 * Validation and migration are not done here: the caller runs the stored text through
 * `parsePack`, the same path as an imported file.
 */
import { serializePack, type Pack } from '@hasta/pack';

export interface StoredState {
  /** The pack as `.hasta` text, or null when remembering is on but nothing valid was kept yet. */
  packText: string | null;
  /** False when the stored pack has changes that were never exported. */
  exported: boolean;
}

export interface DeviceStore {
  /** What is stored, or null when nothing is (the person has not opted in). */
  load(): Promise<StoredState | null>;
  /** Turn remembering on (if it was off) and keep this pack. */
  save(pack: Pack | null, exported?: boolean): Promise<void>;
  /** Delete everything Studio stored on this device. */
  clear(): Promise<void>;
}

/** The single record we write. Keeping it in one key makes "what is written" easy to audit. */
const KEY = 'remembered';

function toStored(pack: Pack | null, exported: boolean): StoredState {
  return { packText: pack ? serializePack(pack) : null, exported };
}

// Treat anything we did not write ourselves as "nothing stored", so a corrupt record
// cannot crash Studio; parsePack reports problems with the pack text itself.
function fromRecord(value: unknown): StoredState | null {
  if (typeof value !== 'object' || value === null) return null;
  const { packText, exported } = value as Record<string, unknown>;
  return {
    packText: typeof packText === 'string' ? packText : null,
    exported: exported === true,
  };
}

// ---------------------------------------------------------------------------
// In memory (tests, and a reference for what the IndexedDB version must do)
// ---------------------------------------------------------------------------

export interface MemoryStore extends DeviceStore {
  /** Every value written, in order, so tests can check exactly what would be stored. */
  readonly writes: StoredState[];
  /** The current record, or undefined when nothing is stored. */
  peek(): unknown;
  /** Put an arbitrary record in place, to simulate old or damaged data. */
  poke(value: unknown): void;
}

export function createMemoryStore(initial?: unknown): MemoryStore {
  let record: unknown = initial;
  const writes: StoredState[] = [];
  return {
    writes,
    peek: () => record,
    poke: (value) => {
      record = value;
    },
    load: () => Promise.resolve(record === undefined ? null : fromRecord(record)),
    save: (pack, exported = false) => {
      record = toStored(pack, exported);
      writes.push(record as StoredState);
      return Promise.resolve();
    },
    clear: () => {
      record = undefined;
      return Promise.resolve();
    },
  };
}

// ---------------------------------------------------------------------------
// IndexedDB (the real thing). Kept thin: open, one get/put/clear, close.
// ---------------------------------------------------------------------------

const DB_NAME = 'hasta-studio';
const STORE_NAME = 'device';

function promised<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

/**
 * Open the database. With `create: false` a missing database is not created (the
 * upgrade is aborted), so merely starting Studio never writes anything to the device.
 */
function open(factory: IDBFactory, create: boolean): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, 1);
    let missing = false;
    request.onupgradeneeded = () => {
      if (!create) {
        missing = true;
        request.transaction?.abort();
        return;
      }
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = (event) => {
      if (missing) {
        event.preventDefault();
        resolve(null);
      } else reject(request.error ?? new Error('Could not open IndexedDB'));
    };
    request.onblocked = () => reject(new Error('Storage is busy in another Studio tab'));
  });
}

export function createIndexedDbStore(factory: IDBFactory = indexedDB): DeviceStore {
  // One short-lived connection per call: nothing stays open, so "forget" can delete
  // the database and other tabs are never blocked.
  async function withStore<T>(
    create: boolean,
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => Promise<T>,
  ): Promise<T | null> {
    const db = await open(factory, create);
    if (!db) return null;
    try {
      const tx = db.transaction(STORE_NAME, mode);
      const [result] = await Promise.all([fn(tx.objectStore(STORE_NAME)), done(tx)]);
      return result;
    } finally {
      db.close();
    }
  }

  return {
    async load() {
      const value = await withStore(false, 'readonly', (s) => promised(s.get(KEY)));
      return value === undefined || value === null ? null : fromRecord(value);
    },
    async save(pack, exported = false) {
      await withStore(true, 'readwrite', (s) => promised(s.put(toStored(pack, exported), KEY)));
    },
    async clear() {
      await withStore(false, 'readwrite', (s) => promised(s.clear()));
      // Also remove the (now empty) database itself. If another tab holds it open the
      // browser finishes this later; the data is already gone, so we do not wait.
      factory.deleteDatabase(DB_NAME);
    },
  };
}

/** The store Studio uses, or null when this browser offers no IndexedDB. */
export function defaultDeviceStore(): DeviceStore | null {
  return typeof indexedDB === 'undefined' ? null : createIndexedDbStore(indexedDB);
}
