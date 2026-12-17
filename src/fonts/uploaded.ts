const DB_NAME = 'gradienttool-fonts'
const STORE = 'fonts'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = work(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export const listUploaded = async (): Promise<string[]> => (await run('readonly', (s) => s.getAllKeys())).map(String)
export const readUploaded = (name: string): Promise<ArrayBuffer | undefined> => run('readonly', (s) => s.get(name))
export const saveUploaded = async (name: string, data: ArrayBuffer): Promise<void> => void (await run('readwrite', (s) => s.put(data, name)))
export const deleteUploaded = async (name: string): Promise<void> => void (await run('readwrite', (s) => s.delete(name)))
