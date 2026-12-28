import { LocalIdentityKeys } from './crypto';

const DB_NAME = 'cryptochat_keystore';
const STORE_NAME = 'identity_keys';
const DB_VERSION = 1;

interface StoredKeyRecord {
  userId: string;
  ecdhPublicKey: CryptoKey;
  ecdhPrivateKey: CryptoKey;
  ecdsaPublicKey: CryptoKey;
  ecdsaPrivateKey: CryptoKey;
  ecdhPublicJwk: JsonWebKey;
  ecdsaPublicJwk: JsonWebKey;
  fingerprint: string;
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalKeys(userId: string, keys: LocalIdentityKeys): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const record: StoredKeyRecord = {
      userId,
      ecdhPublicKey: keys.ecdhPublicKey,
      ecdhPrivateKey: keys.ecdhPrivateKey,
      ecdsaPublicKey: keys.ecdsaPublicKey,
      ecdsaPrivateKey: keys.ecdsaPrivateKey,
      ecdhPublicJwk: keys.ecdhPublicJwk,
      ecdsaPublicJwk: keys.ecdsaPublicJwk,
      fingerprint: keys.fingerprint,
    };
    store.put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLocalKeys(userId: string): Promise<LocalIdentityKeys | null> {
  try {
    const db = await openKeyDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(userId);
      req.onsuccess = () => {
        const result = req.result as StoredKeyRecord | undefined;
        if (!result) {
          resolve(null);
          return;
        }
        resolve({
          ecdhPublicKey: result.ecdhPublicKey,
          ecdhPrivateKey: result.ecdhPrivateKey,
          ecdsaPublicKey: result.ecdsaPublicKey,
          ecdsaPrivateKey: result.ecdsaPrivateKey,
          ecdhPublicJwk: result.ecdhPublicJwk,
          ecdsaPublicJwk: result.ecdsaPublicJwk,
          fingerprint: result.fingerprint,
        });
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearLocalKeys(userId: string): Promise<void> {
  try {
    const db = await openKeyDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cleanup errors
  }
}
