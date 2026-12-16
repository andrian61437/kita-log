import React, { createContext, useState, useContext, useEffect, useRef, useCallback } from 'react';
import { AppState, Platform } from 'react-native';
import {
  getQueueSize,
  registerSyncListeners,
  syncAllQueuedOperations,
} from '../services/syncService';

const OfflineContext = createContext({
  isOffline: false,
  setOffline: () => {},
  pendingOperations: 0,
  syncNow: async () => {},
  isSyncing: false,
});

export const useOffline = () => useContext(OfflineContext);

export const OfflineProvider = ({ children }) => {
  const [isOffline, setIsOffline] = useState(false);
  const [pendingOperations, setPendingOperations] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncTimerRef = useRef(null);
  const mountedRef = useRef(true);

  const checkQueueSize = useCallback(async () => {
    const count = await getQueueSize();
    if (mountedRef.current) {
      setPendingOperations(count);
    }
    return count;
  }, []);

  const syncNow = useCallback(async () => {
    setIsSyncing(true);
    try {
      await syncAllQueuedOperations();
      const remaining = await checkQueueSize();
      if (remaining === 0 && mountedRef.current) {
        setIsOffline(false);
      }
    } catch (error) {
      console.warn('Sync failed:', error);
    } finally {
      if (mountedRef.current) {
        setIsSyncing(false);
      }
    }
  }, [checkQueueSize]);

  useEffect(() => {
    mountedRef.current = true;

    registerSyncListeners({
      onOfflineChange: (offline) => {
        if (mountedRef.current) {
          setIsOffline(Boolean(offline));
        }
      },
      onQueueChange: (count) => {
        if (mountedRef.current) {
          setPendingOperations(count);
        }
      },
    });

    const scheduleSync = () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => {
        syncNow();
      }, 1000);
    };

    const handleOnline = () => {
      if (mountedRef.current) setIsOffline(false);
      scheduleSync();
    };

    const handleOffline = () => {
      if (mountedRef.current) setIsOffline(true);
    };

    const isBrowser =
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function';

    if (isBrowser) {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOffline(true);
      }
    }

    // On native (and web), attempt sync whenever the app comes back to foreground
    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkQueueSize().then((count) => {
          if (count > 0) scheduleSync();
        });
      }
    });

    checkQueueSize();

    return () => {
      mountedRef.current = false;
      registerSyncListeners({});
      if (isBrowser) {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
      appStateSubscription?.remove?.();
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
    };
  }, [checkQueueSize, syncNow]);

  const setOffline = useCallback((offline) => {
    if (mountedRef.current) {
      setIsOffline(Boolean(offline));
    }
  }, []);

  return (
    <OfflineContext.Provider
      value={{
        isOffline,
        setOffline,
        pendingOperations,
        syncNow,
        isSyncing,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
};
