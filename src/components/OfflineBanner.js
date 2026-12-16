import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useOffline } from '../context/OfflineContext';
import { t } from '../styles/designSystem';

const OfflineBanner = () => {
  const { isOffline, pendingOperations, syncNow, isSyncing } = useOffline();
  if (!isOffline && pendingOperations === 0) return null;

  return (
    <View style={styles.banner}>
      <Ionicons name="cloud-offline-outline" size={16} color={t.colors.white} />
      <Text style={styles.text}>
        {isOffline ? 'Offline — showing cached data' : 'Online'}
        {pendingOperations > 0 ? ` (${pendingOperations} pending)` : ''}
      </Text>
      {isSyncing ? (
        <ActivityIndicator size="small" color={t.colors.white} style={styles.spinner} />
      ) : pendingOperations > 0 ? (
        <TouchableOpacity onPress={syncNow} style={styles.syncBtn}>
          <Text style={styles.syncText}>Sync</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.colors.warning,
    paddingVertical: 8,
    paddingHorizontal: 16,
    gap: 8,
  },
  text: {
    color: t.colors.white,
    fontSize: 13,
    fontFamily: t.typography.bodyMedium,
  },
  spinner: {
    marginLeft: 4,
  },
  syncBtn: {
    backgroundColor: t.colors.white,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: t.radius.pill,
    marginLeft: 4,
  },
  syncText: {
    fontSize: 12,
    fontFamily: t.typography.bodySemiBold,
    color: t.colors.warning,
  },
});

export default OfflineBanner;
