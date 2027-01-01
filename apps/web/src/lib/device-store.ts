/** What this device keeps between visits: the last copy of the book, pictures, and entries the server does not have yet. */
let opened: Promise<IDBDatabase> | undefined
function open() {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('vaddi', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('kept')
      request.result.createObjectStore('waiting', { autoIncrement: true })
    }
    request.onsuccess = () => {
      // Another tab may need to remove or upgrade the database.
      request.result.onversionchange = () => { request.result.close(); opened = undefined }
      resolve(request.result)
    }
    request.onerror = () => { opened = undefined; reject(request.error) }
  })
  return opened
}
async function run<T>(name: 'kept' | 'waiting', mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const work = db.transaction(name, mode)
    const request = act(work.objectStore(name))
    work.oncomplete = () => resolve(request.result)
    work.onabort = () => reject(work.error)
  })
}

// A copy is a convenience: a browser that refuses to keep one must not stop the app.
export const recall = <T>(key: string) => run('kept', 'readonly', (store) => store.get(key) as IDBRequest<T | undefined>).catch(() => undefined)
export const keep = (key: string, value: unknown) => run('kept', 'readwrite', (store) => store.put(value, key)).then(() => true, () => false)

/** People's pictures whose person or picture is gone go from this device too. */
export const dropPhotos = (still: Set<string>) => run('kept', 'readwrite', (store) => {
  const keys = store.getAllKeys()
  keys.onsuccess = () => { for (const key of keys.result) if (String(key).startsWith('photo ') && !still.has(String(key).slice(6))) store.delete(key) }
  return keys
}).catch(() => {})

export const addWaiting = (item: object) => run('waiting', 'readwrite', (store) => store.add(item)).then(Number)
export const setWaiting = (key: number, item: object) => run('waiting', 'readwrite', (store) => store.put(item, key))
export const dropWaiting = (key: number) => run('waiting', 'readwrite', (store) => store.delete(key))
export async function listWaiting<T extends object>(): Promise<(T & { key: number })[]> {
  const db = await open().catch(() => null)
  return db ? new Promise((resolve, reject) => {
    const store = db.transaction('waiting').objectStore('waiting')
    const keys = store.getAllKeys(), items = store.getAll()
    store.transaction.oncomplete = () => resolve(items.result.map((item, i) => ({ ...item, key: Number(keys.result[i]) })))
    store.transaction.onabort = () => reject(store.transaction.error)
  }) : []
}

/** When a session ends elsewhere: the copies go, and what was never sent stays until its owner signs in again. */
export const forgetCopies = () => run('kept', 'readwrite', (store) => store.clear()).catch(console.error)
/** On sign-out: the next person to use this device must not find the book. */
export const forgetAll = () => Promise.all([forgetCopies(), run('waiting', 'readwrite', (store) => store.clear())]).catch(console.error)
