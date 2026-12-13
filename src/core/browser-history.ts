import type { SnapshotPort } from './local-history'

function access(body?: string) {
  return new Promise<string | undefined>((resolve, reject) => {
    let settled = false
    const request = indexedDB.open('koi.performance.v1', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('recent')
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      settled = true
      reject(new Error('blocked'))
    }
    request.onsuccess = () => {
      const db = request.result
      if (settled) {
        db.close()
        return
      }
      try {
        const tx = db.transaction('recent', body === undefined ? 'readonly' : 'readwrite')
        const store = tx.objectStore('recent')
        const op = body === undefined ? store.get('last') : store.put(body, 'last')
        tx.oncomplete = () =>
          resolve(body === undefined ? (op.result as string | undefined) : undefined)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}
export const browserHistory: SnapshotPort = {
  read: () => access(),
  save: async (value) => {
    await access(value)
  }
}
