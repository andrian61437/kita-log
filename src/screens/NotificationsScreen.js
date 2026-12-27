import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, StatusBar, FlatList,
  ActivityIndicator, RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { getDocuments, updateDocument } from '../services/firestoreService';
import { t } from '../styles/designSystem';
import FadeInView from '../components/FadeInView';
import { useFormat } from '../utils/format';

const NotificationsScreen = ({ onClose, navigation }) => {
  const insets = useSafeAreaInsets();
  const { user, activeBusinessId } = useAuth();
  const { formatRelativeTime } = useFormat();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const handleClose = () => {
    if (onClose) onClose();
    else navigation?.goBack?.();
  };

  const loadNotifications = useCallback(
    async (isRefresh = false) => {
      if (!user?.uid) {
        setItems([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const [notifDocs, invDocs] = await Promise.all([
          getDocuments(
            'notifications',
            [{ field: 'user_id', operator: '==', value: user.uid }],
            { orderByField: 'created_at', orderDirection: 'desc', limit: 50 }
          ).catch(() => []),
          activeBusinessId
            ? getDocuments('inventory', [
                { field: 'business_id', operator: '==', value: activeBusinessId },
              ]).catch(() => [])
            : Promise.resolve([]),
        ]);

        const lowStockAlerts = (invDocs || [])
          .filter((d) => Number(d.current_stock) <= Number(d.low_stock_threshold))
          .map((d) => ({
            id: `stock_${d.id}`,
            isLiveStock: true,
            read: false,
            icon: 'cube-outline',
            color: Number(d.current_stock) <= 0 ? t.colors.danger : t.colors.warning,
            title: Number(d.current_stock) <= 0 ? 'Out of Stock' : 'Low Stock Warning',
            desc: `${d.item_name} (${d.current_stock} ${d.unit} remaining)`,
            createdAt: null,
            timeLabel: 'Active now',
          }));

        const savedAlerts = (notifDocs || []).map((n) => ({
          id: n.id,
          isLiveStock: false,
          read: Boolean(n.read),
          icon:
            n.type === 'low_stock'
              ? 'alert-circle-outline'
              : n.type === 'subscription'
              ? 'rocket-outline'
              : 'notifications-outline',
          color:
            n.type === 'low_stock'
              ? t.colors.warning
              : n.type === 'subscription'
              ? t.colors.success
              : t.colors.primary,
          title: n.title || 'Notification',
          desc: n.body || '',
          createdAt: n.created_at || null,
          timeLabel: null,
        }));

        setItems([...lowStockAlerts, ...savedAlerts]);
      } catch (e) {
        console.warn('Notifications load error:', e?.message);
      } finally {
        if (isRefresh) setRefreshing(false);
        else setLoading(false);
      }
    },
    [user?.uid, activeBusinessId]
  );

  useFocusEffect(
    useCallback(() => {
      loadNotifications();
    }, [loadNotifications])
  );

  const handleMarkAllRead = async () => {
    const unread = items.filter((item) => !item.isLiveStock && !item.read);
    if (unread.length === 0) return;
    const nowIso = new Date().toISOString();
    await Promise.all(
      unread.map((item) =>
        updateDocument('notifications', item.id, { read: true, updated_at: nowIso }).catch(() => {})
      )
    );
    setItems((prev) => prev.map((i) => (i.isLiveStock ? i : { ...i, read: true })));
  };

  return (
    <FadeInView style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.surface} />
      <View style={styles.header}>
        <TouchableOpacity onPress={handleClose} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={t.colors.dark} />
        </TouchableOpacity>
        <Text style={styles.title}>Notifications</Text>
        <TouchableOpacity onPress={handleMarkAllRead}>
          <Text style={styles.markRead}>Mark read</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={t.colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadNotifications(true)} />
          }
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={[styles.card, !item.read && styles.unreadCard]}>
              <View style={[styles.iconBox, { backgroundColor: `${item.color}18` }]}>
                <Ionicons name={item.icon} size={22} color={item.color} />
              </View>
              <View style={styles.info}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardDesc}>{item.desc}</Text>
                <Text style={styles.cardTime}>
                  {item.timeLabel || formatRelativeTime(item.createdAt)}
                </Text>
              </View>
              {!item.read && <View style={styles.unreadDot} />}
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="checkmark-done-circle-outline" size={48} color={t.colors.success} />
              <Text style={styles.emptyText}>You're all caught up!</Text>
            </View>
          }
        />
      )}
    </FadeInView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: t.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.colors.surface, paddingVertical: t.spacing.md, paddingHorizontal: t.spacing.lg, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-start' },
  title: { fontSize: 18, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  markRead: { fontSize: 13, fontFamily: t.typography.bodySemiBold, color: t.colors.primary },
  list: { padding: t.spacing.lg, paddingBottom: 30 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: t.colors.surface, borderRadius: 16, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, marginBottom: t.spacing.md, ...t.shadows.sm },
  unreadCard: { borderColor: `${t.colors.primary}50` },
  iconBox: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: t.spacing.lg },
  info: { flex: 1 },
  cardTitle: { fontSize: 15, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.dark },
  cardDesc: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 2 },
  cardTime: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 4 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: t.colors.primary, marginLeft: 8 },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyText: { fontSize: 15, fontFamily: t.typography.bodyMedium, color: t.colors.medium, marginTop: 12 },
});

export default NotificationsScreen;
