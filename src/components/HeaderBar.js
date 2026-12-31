import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Modal, FlatList, Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { getDocuments } from '../services/firestoreService';
import { t } from '../styles/designSystem';
import UserAvatar from './UserAvatar';

const HeaderBar = ({
  onProfilePress,
  onBusinessPress,
  onSearchPress,
  onChatPress,
  onNotificationsPress,
}) => {
  const insets = useSafeAreaInsets();
  const {
    user,
    activeBusiness,
    activeBusinessId,
    settings,
    profileCustomization,
    inventoryVersion,
  } = useAuth();
  const [alertCount, setAlertCount] = useState(0);
  const [alertDropdown, setAlertDropdown] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(-20)).current;

  const avatarColor = settings?.avatar_color || t.colors.primary;
  const businessName = activeBusiness?.business_name || '';

  useEffect(() => {
    if (!user || !activeBusinessId) {
      setAlerts([]);
      setAlertCount(0);
      return;
    }

    let cancelled = false;
    const fetchAlerts = async () => {
      try {
        const invDocs = await getDocuments('inventory', [
          { field: 'business_id', operator: '==', value: activeBusinessId },
        ]);
        if (cancelled) return;
        const lowStockItems = invDocs
          .filter((d) => Number(d.current_stock) <= Number(d.low_stock_threshold))
          .map((d) => ({
            id: d.id,
            message: `${d.item_name}: ${d.current_stock} ${d.unit} left`,
            icon: 'cube-outline',
            color: Number(d.current_stock) <= 0 ? t.colors.danger : t.colors.warning,
          }));
        setAlerts(lowStockItems);
        setAlertCount(lowStockItems.length);
      } catch (e) {
        console.warn('Alert fetch error:', e?.message);
      }
    };
    fetchAlerts();

    return () => {
      cancelled = true;
    };
  }, [user, activeBusinessId, inventoryVersion]);

  useEffect(() => {
    if (alertDropdown) {
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.timing(slideAnim, { toValue: 0, duration: 250, useNativeDriver: true }),
      ]).start();
    } else {
      fadeAnim.setValue(0);
      slideAnim.setValue(-20);
    }
  }, [alertDropdown, fadeAnim, slideAnim]);

  return (
    <>
      <View style={[styles.container, { paddingTop: insets.top + 4 }]}>
        <View style={styles.leftIcons}>
          <TouchableOpacity onPress={onProfilePress} style={styles.avatarBtn} activeOpacity={0.6}>
            <UserAvatar
              photoUri={profileCustomization?.photo_uri}
              color={avatarColor}
              username={user?.username}
              email={user?.email}
              size={36}
            />
          </TouchableOpacity>
          {onSearchPress ? (
            <TouchableOpacity onPress={onSearchPress} style={styles.iconBtnLeft} activeOpacity={0.6}>
              <Ionicons name="search-outline" size={21} color={t.colors.dark} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity style={styles.brand} onPress={onBusinessPress} activeOpacity={0.7}>
          <View style={styles.logoRow}>
            <Text style={styles.kita}>KITA</Text>
            <Text style={styles.log}>-LOG</Text>
          </View>
          {businessName ? (
            <Text style={styles.businessName} numberOfLines={1}>
              {businessName}
            </Text>
          ) : null}
        </TouchableOpacity>

        <View style={styles.rightIcons}>
          {onChatPress ? (
            <TouchableOpacity onPress={onChatPress} style={styles.iconBtn} activeOpacity={0.6}>
              <Ionicons name="sparkles-outline" size={21} color={t.colors.primary} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={onBusinessPress} style={styles.iconBtn} activeOpacity={0.6}>
            <Ionicons name="briefcase-outline" size={21} color={t.colors.dark} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setAlertDropdown(!alertDropdown)}
            style={styles.iconBtn}
            activeOpacity={0.6}
          >
            <Ionicons
              name={alertCount > 0 ? 'notifications' : 'notifications-outline'}
              size={21}
              color={t.colors.dark}
            />
            {alertCount > 0 && <View style={styles.alertDot} />}
          </TouchableOpacity>
        </View>
      </View>

      <Modal
        visible={alertDropdown}
        transparent
        animationType="none"
        onRequestClose={() => setAlertDropdown(false)}
      >
        <TouchableOpacity
          style={styles.dropdownOverlay}
          activeOpacity={1}
          onPress={() => setAlertDropdown(false)}
        >
          <Animated.View
            style={[
              styles.dropdownContainer,
              { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
            ]}
          >
            <View style={styles.dropdownHeader}>
              <Text style={styles.dropdownTitle}>Stock Alerts ({alertCount})</Text>
              <TouchableOpacity onPress={() => setAlertDropdown(false)}>
                <Ionicons name="close" size={20} color={t.colors.medium} />
              </TouchableOpacity>
            </View>
            {alerts.length === 0 ? (
              <View style={styles.emptyAlerts}>
                <Ionicons name="checkmark-done-circle-outline" size={48} color={t.colors.success} />
                <Text style={styles.emptyAlertsText}>All stock levels healthy!</Text>
              </View>
            ) : (
              <FlatList
                data={alerts}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => (
                  <View style={styles.alertItem}>
                    <View style={[styles.alertIconBox, { backgroundColor: `${item.color}15` }]}>
                      <Ionicons name={item.icon} size={18} color={item.color} />
                    </View>
                    <Text style={styles.alertText}>{item.message}</Text>
                  </View>
                )}
                style={{ maxHeight: 260 }}
              />
            )}
            {onNotificationsPress ? (
              <TouchableOpacity
                style={styles.viewAllBtn}
                onPress={() => {
                  setAlertDropdown(false);
                  onNotificationsPress();
                }}
              >
                <Text style={styles.viewAllText}>View All Notifications</Text>
                <Ionicons name="arrow-forward" size={15} color={t.colors.primary} />
              </TouchableOpacity>
            ) : null}
          </Animated.View>
        </TouchableOpacity>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: t.colors.surface,
    paddingHorizontal: t.spacing.md,
    paddingBottom: t.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
  },
  leftIcons: { flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 80 },
  avatarBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  iconBtnLeft: { width: 38, height: 40, justifyContent: 'center', alignItems: 'center' },
  avatar: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  brand: { flexDirection: 'column', alignItems: 'center', flex: 1, paddingHorizontal: 4 },
  logoRow: { flexDirection: 'row', alignItems: 'baseline' },
  kita: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.primary },
  log: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.secondary },
  businessName: { fontSize: 11, fontFamily: t.typography.bodyMedium, color: t.colors.medium, marginTop: 2, maxWidth: 150 },
  rightIcons: { flexDirection: 'row', alignItems: 'center', gap: 0, minWidth: 80, justifyContent: 'flex-end' },
  iconBtn: { width: 36, height: 40, justifyContent: 'center', alignItems: 'center' },
  alertDot: { position: 'absolute', top: 8, right: 6, width: 8, height: 8, borderRadius: 4, backgroundColor: t.colors.danger },
  dropdownOverlay: { flex: 1, justifyContent: 'flex-start', paddingTop: 96, paddingHorizontal: t.spacing.lg, backgroundColor: 'rgba(15,23,42,0.18)' },
  dropdownContainer: { backgroundColor: t.colors.surface, borderRadius: t.radius.modal, padding: t.spacing.lg, ...t.shadows.lg },
  dropdownHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: t.spacing.md },
  dropdownTitle: { fontSize: 17, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  emptyAlerts: { alignItems: 'center', paddingVertical: t.spacing.xxl },
  emptyAlertsText: { fontSize: 14, color: t.colors.medium, marginTop: t.spacing.md, fontFamily: t.typography.body },
  alertItem: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, paddingVertical: t.spacing.md, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  alertIconBox: { width: 36, height: 36, borderRadius: t.radius.input, justifyContent: 'center', alignItems: 'center' },
  alertText: { fontSize: 14, fontFamily: t.typography.body, color: t.colors.dark, flex: 1, lineHeight: 20 },
  viewAllBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: t.spacing.md, marginTop: t.spacing.sm, borderTopWidth: 1, borderTopColor: t.colors.border },
  viewAllText: { fontSize: 13, fontFamily: t.typography.bodySemiBold, color: t.colors.primary },
});

export default HeaderBar;
