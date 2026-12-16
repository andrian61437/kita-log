import AsyncStorage from '@react-native-async-storage/async-storage';
import { addDoc, updateDoc, deleteDoc, collection, doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';

export const QUEUE_KEY = '@kita_log_write_queue';
export const CACHE_PREFIX = '@kita_log_cache_';

let activeSyncPromise = null;
const listeners = {
  onOfflineChange: null,
  onQueueChange: null,
};

export function registerSyncListeners({ onOfflineChange, onQueueChange } = {}) {
  listeners.onOfflineChange = onOfflineChange || null;
  listeners.onQueueChange = onQueueChange || null;
}

export function notifyOfflineState(isOffline) {
  if (typeof listeners.onOfflineChange === 'function') {
    listeners.onOfflineChange(isOffline);
  }
}

async function notifyQueueCount(count) {
  if (typeof listeners.onQueueChange === 'function') {
    listeners.onQueueChange(count);
  }
}

const NON_RETRYABLE_CODES = new Set([
  'permission-denied',
  'invalid-argument',
  'not-found',
  'already-exists',
  'unauthenticated',
  'failed-precondition',
]);

export function isRetryableNetworkError(error) {
  const code = error?.code ? String(error.code).replace(/^firestore\//, '') : '';
  if (NON_RETRYABLE_CODES.has(code)) return false;
  return true;
}

export async function enqueueWriteOperation(operation) {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    const queue = raw ? JSON.parse(raw) : [];
    // Use queueId so operation.docId (or legacy operation.id) is never overwritten!
    const entry = {
      ...operation,
      docId: operation.docId ?? (typeof operation.id === 'string' ? operation.id : null),
      queueId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      queuedAt: new Date().toISOString(),
    };
    queue.push(entry);
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    await notifyQueueCount(queue.length);
    return entry;
  } catch (e) {
    console.warn('Queue write failed:', e);
    return null;
  }
}

/**
 * Flushes all queued offline operations with a single shared in-flight mutex
 * so concurrent triggers cannot replay the same operation twice.
 */
export async function syncAllQueuedOperations() {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    try {
      const queueData = await AsyncStorage.getItem(QUEUE_KEY);
      if (!queueData) {
        await notifyQueueCount(0);
        return { succeeded: 0, failed: 0 };
      }

      const queue = JSON.parse(queueData);
      if (!Array.isArray(queue) || queue.length === 0) {
        await notifyQueueCount(0);
        return { succeeded: 0, failed: 0 };
      }

      const failedOperations = [];
      let succeeded = 0;

      for (const op of queue) {
        const targetId = op.docId ?? (typeof op.id === 'string' ? op.id : null);
        try {
          switch (op.type) {
            case 'add':
              await addDoc(collection(db, op.collection), op.data);
              succeeded++;
              break;
            case 'update':
              if (!targetId) throw new Error('Missing target docId for queued update');
              await updateDoc(doc(db, op.collection, String(targetId)), op.data);
              succeeded++;
              break;
            case 'delete':
              if (!targetId) throw new Error('Missing target docId for queued delete');
              await deleteDoc(doc(db, op.collection, String(targetId)));
              succeeded++;
              break;
            case 'set':
              if (!targetId) throw new Error('Missing target docId for queued set');
              await setDoc(doc(db, op.collection, String(targetId)), op.data, { merge: true });
              succeeded++;
              break;
            default:
              console.warn('Dropping unknown queued operation:', op.type);
          }
        } catch (error) {
          console.warn('Failed to sync queued operation:', op.type, op.collection, error?.message);
          // Only retain retryable network failures; drop permanently invalid/corrupt ops
          if (isRetryableNetworkError(error) && (op.type === 'add' || targetId)) {
            failedOperations.push(op);
          }
        }
      }

      await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(failedOperations));
      await notifyQueueCount(failedOperations.length);
      if (failedOperations.length === 0) {
        notifyOfflineState(false);
      }

      return { succeeded, failed: failedOperations.length };
    } finally {
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

export async function getQueueSize() {
  try {
    const queueData = await AsyncStorage.getItem(QUEUE_KEY);
    if (!queueData) return 0;
    const parsed = JSON.parse(queueData);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export async function clearSyncQueue() {
  try {
    await AsyncStorage.setItem(QUEUE_KEY, '[]');
    await notifyQueueCount(0);
  } catch (e) {
    console.warn('Failed to clear queue:', e);
  }
}

export async function clearOfflineCacheAndQueue() {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const keysToRemove = allKeys.filter(
      (k) => k === QUEUE_KEY || k.startsWith(CACHE_PREFIX)
    );
    if (keysToRemove.length > 0) {
      await AsyncStorage.multiRemove(keysToRemove);
    }
    await notifyQueueCount(0);
    notifyOfflineState(false);
  } catch (e) {
    console.warn('Failed to clear offline cache and queue:', e);
  }
}
