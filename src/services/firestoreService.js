import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  limit as firestoreLimit,
  setDoc,
} from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { db } from '../../firebase';
import {
  CACHE_PREFIX,
  enqueueWriteOperation,
  isRetryableNetworkError,
  notifyOfflineState,
  syncAllQueuedOperations,
} from './syncService';

async function cacheData(key, data) {
  try {
    await AsyncStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data));
  } catch (e) {
    console.warn('Cache write failed:', e);
  }
}

async function getCachedData(key) {
  try {
    const data = await AsyncStorage.getItem(CACHE_PREFIX + key);
    return data ? JSON.parse(data) : null;
  } catch (e) {
    console.warn('Cache read failed:', e);
    return null;
  }
}

export const addDocument = async (collectionName, data) => {
  try {
    const docRef = await addDoc(collection(db, collectionName), data);
    notifyOfflineState(false);
    syncAllQueuedOperations().catch(() => {});
    return docRef;
  } catch (e) {
    if (isRetryableNetworkError(e)) {
      await enqueueWriteOperation({ type: 'add', collection: collectionName, data });
      notifyOfflineState(true);
    }
    throw e;
  }
};

export const updateDocument = async (collectionName, docId, data) => {
  try {
    await updateDoc(doc(db, collectionName, docId), data);
    notifyOfflineState(false);
    syncAllQueuedOperations().catch(() => {});
    return true;
  } catch (e) {
    if (isRetryableNetworkError(e)) {
      await enqueueWriteOperation({ type: 'update', collection: collectionName, docId, data });
      notifyOfflineState(true);
    }
    throw e;
  }
};

export const deleteDocument = async (collectionName, docId) => {
  try {
    await deleteDoc(doc(db, collectionName, docId));
    notifyOfflineState(false);
    syncAllQueuedOperations().catch(() => {});
    return true;
  } catch (e) {
    if (isRetryableNetworkError(e)) {
      await enqueueWriteOperation({ type: 'delete', collection: collectionName, docId });
      notifyOfflineState(true);
    }
    throw e;
  }
};

export const setDocument = async (collectionName, docId, data) => {
  try {
    await setDoc(doc(db, collectionName, docId), data, { merge: true });
    notifyOfflineState(false);
    syncAllQueuedOperations().catch(() => {});
    return true;
  } catch (e) {
    if (isRetryableNetworkError(e)) {
      await enqueueWriteOperation({ type: 'set', collection: collectionName, docId, data });
      notifyOfflineState(true);
    }
    throw e;
  }
};

export const getSingleDocument = async (collectionName, docId) => {
  const cacheKey = `${collectionName}_${docId}`;
  try {
    const docSnap = await getDoc(doc(db, collectionName, docId));
    notifyOfflineState(false);
    if (docSnap.exists()) {
      const data = { id: docSnap.id, ...docSnap.data() };
      await cacheData(cacheKey, data);
      return data;
    }
    return null;
  } catch (e) {
    if (isRetryableNetworkError(e)) {
      notifyOfflineState(true);
    }
    const cached = await getCachedData(cacheKey);
    return cached || null;
  }
};

export const getDocuments = async (collectionName, filters = [], options = {}) => {
  const cacheKey = `${collectionName}_${JSON.stringify(filters)}_${JSON.stringify(options)}`;
  try {
    const constraints = filters.map(({ field, operator, value }) => where(field, operator, value));
    if (options.orderByField) {
      constraints.push(orderBy(options.orderByField, options.orderDirection || 'desc'));
    }
    if (options.limit) {
      constraints.push(firestoreLimit(options.limit));
    }
    const q = query(collection(db, collectionName), ...constraints);
    const snap = await getDocs(q);
    notifyOfflineState(false);
    const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    await cacheData(cacheKey, docs);
    return docs;
  } catch (e) {
    if (isRetryableNetworkError(e)) {
      notifyOfflineState(true);
    }
    const cached = await getCachedData(cacheKey);
    return cached || [];
  }
};
