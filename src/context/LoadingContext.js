import React, { createContext, useState, useContext, useRef, useEffect, useCallback } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, Modal } from 'react-native';
import { t } from '../styles/designSystem';

const LoadingContext = createContext({
  showLoading: () => {},
  hideLoading: () => {},
});

export const useLoading = () => useContext(LoadingContext);

export const LoadingProvider = ({ children }) => {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState('Your request is being processed...');
  const startTimeRef = useRef(0);
  const hideTimerRef = useRef(null);
  const minDisplayMs = 300;

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const showLoading = useCallback((msg = 'Your request is being processed...') => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setMessage(msg);
    setVisible(true);
    startTimeRef.current = Date.now();
  }, []);

  const hideLoading = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    const elapsed = Date.now() - startTimeRef.current;
    const remaining = minDisplayMs - elapsed;
    if (remaining > 0) {
      hideTimerRef.current = setTimeout(() => {
        setVisible(false);
        hideTimerRef.current = null;
      }, remaining);
    } else {
      setVisible(false);
    }
  }, []);

  return (
    <LoadingContext.Provider value={{ showLoading, hideLoading }}>
      {children}
      {visible && (
        <Modal visible transparent animationType="fade">
          <View style={styles.overlay}>
            <View style={styles.card}>
              <ActivityIndicator size="large" color={t.colors.primary} />
              <Text style={styles.text}>{message}</Text>
            </View>
          </View>
        </Modal>
      )}
    </LoadingContext.Provider>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(248, 250, 252, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    maxWidth: '80%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 5,
  },
  text: {
    marginTop: 16,
    fontSize: 14,
    fontFamily: 'Inter-Medium',
    color: '#0F172A',
    textAlign: 'center',
  },
});
