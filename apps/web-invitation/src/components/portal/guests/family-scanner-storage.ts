export interface FamilyOfflineGuest {
  guestId: string;
  name: string;
  category: string;
  isVip: boolean;
  tableNumber: string | null;
  maxPax: number;
  invitationId: string | null;
  uniqueCode: string | null;
  status: 'CHECKED_IN' | 'PARTIAL' | 'NOT_CHECKED_IN';
  scannedPax: number;
  lastScannedAt: string | null;
}

export interface FamilyOfflineOp {
  opId: string;
  type: 'CHECK_IN' | 'WALK_IN' | 'UNDO';
  code?: string;
  pax?: number;
  guestId?: string;
  invitationId?: string;
  walkInData?: {
    name: string;
    pax?: number;
    category?: string;
    tableNumber?: string;
  };
  clientTimestamp: string;
}

export interface FamilyOfflineMeta {
  eventId: string;
  eventTitle: string;
  eventDate: string;
  generatedAt: string;
  expiresAt: string;
  totalGuests: number;
}

const DB_VERSION = 1;

function dbName(eventId: string): string {
  return `irvite_family_scanner_${eventId}`;
}

function openDb(eventId: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }
    const req = window.indexedDB.open(dbName(eventId), DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('guests')) {
        const store = db.createObjectStore('guests', { keyPath: 'guestId' });
        store.createIndex('uniqueCode', 'uniqueCode', { unique: false });
      }
      if (!db.objectStoreNames.contains('pendingOps')) {
        db.createObjectStore('pendingOps', { keyPath: 'opId' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFamilySnapshot(
  eventId: string,
  snapshot: FamilyOfflineMeta & { guests: FamilyOfflineGuest[] },
): Promise<void> {
  const db = await openDb(eventId);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['guests', 'meta'], 'readwrite');
    const guestsStore = tx.objectStore('guests');
    guestsStore.clear();
    for (const guest of snapshot.guests) guestsStore.put(guest);
    const meta: FamilyOfflineMeta = {
      eventId: snapshot.eventId,
      eventTitle: snapshot.eventTitle,
      eventDate: snapshot.eventDate,
      generatedAt: snapshot.generatedAt,
      expiresAt: snapshot.expiresAt,
      totalGuests: snapshot.totalGuests,
    };
    tx.objectStore('meta').put({ key: 'event_meta', value: meta });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadFamilySnapshot(
  eventId: string,
): Promise<{ meta: FamilyOfflineMeta | null; guests: FamilyOfflineGuest[] }> {
  try {
    const db = await openDb(eventId);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['meta', 'guests'], 'readonly');
      const metaReq = tx.objectStore('meta').get('event_meta');
      const guestsReq = tx.objectStore('guests').getAll();
      tx.oncomplete = () => {
        db.close();
        resolve({
          meta: (metaReq.result?.value as FamilyOfflineMeta | undefined) ?? null,
          guests: (guestsReq.result as FamilyOfflineGuest[]) ?? [],
        });
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    return { meta: null, guests: [] };
  }
}

export function searchFamilySnapshot(
  guests: FamilyOfflineGuest[],
  query: string,
): FamilyOfflineGuest[] {
  const q = query.trim().toLowerCase();
  if (!q) return guests.slice(0, 20);
  return guests
    .filter((g) => {
      const hay = `${g.name} ${g.tableNumber ?? ''} ${g.category} ${g.uniqueCode ?? ''}`.toLowerCase();
      return hay.includes(q);
    })
    .slice(0, 25);
}

export async function findFamilyGuestByCode(
  eventId: string,
  code: string,
): Promise<FamilyOfflineGuest | null> {
  const { guests } = await loadFamilySnapshot(eventId);
  return guests.find((g) => g.uniqueCode === code) ?? null;
}

export async function updateFamilyGuestLocal(
  eventId: string,
  guestId: string,
  scannedPax: number,
): Promise<void> {
  try {
    const db = await openDb(eventId);
    return new Promise((resolve, reject) => {
      const tx = db.transaction('guests', 'readwrite');
      const store = tx.objectStore('guests');
      const getReq = store.get(guestId);
      getReq.onsuccess = () => {
        const current = getReq.result as FamilyOfflineGuest | undefined;
        if (current) {
          const nextPax = Math.max(0, Math.min(current.maxPax, scannedPax));
          const status: FamilyOfflineGuest['status'] =
            nextPax >= current.maxPax ? 'CHECKED_IN' : nextPax > 0 ? 'PARTIAL' : 'NOT_CHECKED_IN';
          store.put({
            ...current,
            scannedPax: nextPax,
            status,
            lastScannedAt: new Date().toISOString(),
          });
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore storage failures
  }
}

export async function addLocalFamilyWalkIn(
  eventId: string,
  guest: FamilyOfflineGuest,
): Promise<void> {
  try {
    const db = await openDb(eventId);
    return new Promise((resolve, reject) => {
      const tx = db.transaction('guests', 'readwrite');
      tx.objectStore('guests').put(guest);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore storage failures
  }
}

export async function enqueueFamilyOp(eventId: string, op: FamilyOfflineOp): Promise<void> {
  const db = await openDb(eventId);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pendingOps', 'readwrite');
    tx.objectStore('pendingOps').put(op);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function listFamilyOps(eventId: string): Promise<FamilyOfflineOp[]> {
  try {
    const db = await openDb(eventId);
    return new Promise((resolve, reject) => {
      const tx = db.transaction('pendingOps', 'readonly');
      const req = tx.objectStore('pendingOps').getAll();
      req.onsuccess = () => {
        db.close();
        const list = (req.result as FamilyOfflineOp[]) ?? [];
        list.sort((a, b) => a.clientTimestamp.localeCompare(b.clientTimestamp));
        resolve(list);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

export async function removeFamilyOps(eventId: string, opIds: string[]): Promise<void> {
  if (opIds.length === 0) return;
  try {
    const db = await openDb(eventId);
    return new Promise((resolve, reject) => {
      const tx = db.transaction('pendingOps', 'readwrite');
      const store = tx.objectStore('pendingOps');
      for (const id of opIds) store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore
  }
}
