import React, { useState } from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../styles/designSystem';
import AddTransactionModal from './AddTransactionModal';

export const BOTTOM_NAV_BAR_HEIGHT = 64;

const tabs = [
  { key: 'Dashboard', icon: 'home-outline', activeIcon: 'home', label: 'Home' },
  { key: 'Transactions', icon: 'list-outline', activeIcon: 'list', label: 'Transact' },
  { key: 'FAB', isFab: true },
  { key: 'Stock', icon: 'cube-outline', activeIcon: 'cube', label: 'Stocks' },
  { key: 'Insights', icon: 'stats-chart-outline', activeIcon: 'stats-chart', label: 'Insights' },
];

const BottomNav = ({ activeTab, onTabPress, onTransactionAdded }) => {
  const insets = useSafeAreaInsets();
  const [modalVisible, setModalVisible] = useState(false);
  const bottomInset = Math.max(Number(insets?.bottom) || 0, t.spacing.sm);

  return (
    <>
      <View pointerEvents="box-none" style={styles.wrapper}>
        <View style={[styles.bar, { paddingBottom: bottomInset }]}>
          {tabs.map((tab) => {
            if (tab.isFab) {
              return (
                <View key="fab" pointerEvents="box-none" style={styles.fabSlot}>
                  <TouchableOpacity
                    style={styles.fab}
                    onPress={() => setModalVisible(true)}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="add" size={28} color={t.colors.white} />
                  </TouchableOpacity>
                </View>
              );
            }
            const isActive = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={styles.tab}
                onPress={() => onTabPress(tab.key)}
                activeOpacity={0.65}
              >
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={22}
                  color={isActive ? t.colors.primary : t.colors.medium}
                />
                <Text style={[styles.label, isActive && styles.labelActive]}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
      <AddTransactionModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onTransactionAdded={onTransactionAdded}
      />
    </>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 24, // room inside bounds so the raised + button is never clipped on Android
    zIndex: 100,
    elevation: 16,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    minHeight: BOTTOM_NAV_BAR_HEIGHT,
    backgroundColor: t.colors.surface,
    borderTopWidth: 1,
    borderTopColor: t.colors.border,
    paddingTop: t.spacing.sm,
    flexShrink: 0,
    ...t.shadows.lg,
  },
  tab: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingVertical: t.spacing.xs,
  },
  label: {
    fontSize: 10,
    fontFamily: t.typography.bodySemiBold,
    fontWeight: '600',
    color: t.colors.medium,
    marginTop: 2,
  },
  labelActive: {
    color: t.colors.primary,
  },
  fabSlot: {
    width: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: t.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: -28,
    borderWidth: 3,
    borderColor: t.colors.surface,
    ...t.shadows.lg,
  },
});

export default BottomNav;
