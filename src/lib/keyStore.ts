import { LocalIdentityKeys } from './crypto';

interface StoredKeyRecord extends LocalIdentityKeys {
  userId: string;
}

/**
 * IndexedDB storage repository class for client-side identity key pairs.
 */
export class IdentityKeyStore {
  constructor(
    private readonly dbName = 'cryptochat_keystore',
    private readonly storeName = 'identity_keys',
    private readonly dbVersion = 1
  ) {}

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, this.dbVersion);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: 'userId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async save(userId: string, keys: LocalIdentityKeys): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readwrite');
      const record: StoredKeyRecord = { userId, ...keys };
      tx.objectStore(this.storeName).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async load(userId: string): Promise<LocalIdentityKeys | null> {
    try {
      const db = await this.openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).get(userId);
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

  async clear(userId: string): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).delete(userId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Ignore cleanup errors
    }
  }
}

export const identityKeyStore = new IdentityKeyStore();

export const saveLocalKeys = (userId: string, keys: LocalIdentityKeys) =>
  identityKeyStore.save(userId, keys);
export const loadLocalKeys = (userId: string) => identityKeyStore.load(userId);
export const clearLocalKeys = (userId: string) => identityKeyStore.clear(userId);
