import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  StatusBar,
  RefreshControl,
  Animated,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { getDocuments } from '../services/firestoreService';
import { t } from '../styles/designSystem';
import { useFormat } from '../utils/format';
import { getCurrentMonthString, getMonthStartString } from '../utils/dateUtils';
import {
  computeWalletBreakdown,
  getSaleCollectionBreakdown,
  PAYMENT_METHODS,
} from '../utils/analyticsUtils';
import PressableScale from '../components/PressableScale';

const SkeletonPulse = ({ style, delay = 0 }) => {
  const opacity = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 800, delay, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 800, useNativeDriver: true }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [delay, opacity]);
  return <Animated.View style={[styles.skeletonBlock, style, { opacity }]} />;
};

const DashboardScreen = ({ navigation, onOpenUtang, refreshKey }) => {
  const { user, activeBusinessId, openAddBusinessModal } = useAuth();
  const { formatCurrency, formatDate } = useFormat();
  const [stats, setStats] = useState({
    cashBalance: 0,
    collectedIncome: 0,
    uncollectedUtang: 0,
    utangCount: 0,
    expenses: 0,
    budgetSpent: 0,
    budgetLimit: 0,
    items: 0,
    lowStock: 0,
    wallets: computeWalletBreakdown([]),
  });
  const [recentTransactions, setRecentTransactions] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const fetchStats = useCallback(async (isRefresh = false) => {
    if (!user || !activeBusinessId) {
      setLoading(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const monthStart = getMonthStartString();
      const monthStr = getCurrentMonthString();

      const [allTx, invDocs, budgetDocs] = await Promise.all([
        getDocuments(
          'transactions',
          [{ field: 'business_id', operator: '==', value: activeBusinessId }],
          { orderByField: 'date', orderDirection: 'desc', limit: 250 }
        ),
        getDocuments('inventory', [
          { field: 'business_id', operator: '==', value: activeBusinessId },
        ]),
        getDocuments('budgets', [
          { field: 'business_id', operator: '==', value: activeBusinessId },
          { field: 'month', operator: '==', value: monthStr },
        ]),
      ]);

      let collectedIncome = 0;
      let uncollectedUtang = 0;
      let utangCount = 0;
      let expenses = 0;
      let monthExpenses = 0;

      allTx.forEach((d) => {
        const amt = Number(d.amount) || 0;
        if (d.type === 'sale') {
          const { collected, balanceDue } = getSaleCollectionBreakdown(d);
          collectedIncome += collected;
          if (balanceDue > 0) {
            uncollectedUtang += balanceDue;
            utangCount++;
          }
        } else {
          expenses += amt;
          if (d.date >= monthStart) {
            monthExpenses += amt;
          }
        }
      });

      const wallets = computeWalletBreakdown(allTx);

      const sorted = [...allTx].sort(
        (a, b) =>
          (b.date || '').localeCompare(a.date || '') ||
          (b.time || '').localeCompare(a.time || '')
      );
      setRecentTransactions(sorted.slice(0, 5));

      let lowStockCount = 0;
      invDocs.forEach((d) => {
        if (Number(d.current_stock) <= Number(d.low_stock_threshold)) {
          lowStockCount++;
        }
      });

      const byCategory = new Map();
      budgetDocs.forEach((b) => {
        if (b.category_id) byCategory.set(b.category_id, Number(b.amount) || 0);
      });
      let budgetLimit = 0;
      byCategory.forEach((amt) => {
        budgetLimit += amt;
      });

      setStats({
        cashBalance: collectedIncome - expenses,
        collectedIncome,
        uncollectedUtang,
        utangCount,
        expenses,
        budgetSpent: monthExpenses,
        budgetLimit,
        items: invDocs.length,
        lowStock: lowStockCount,
        wallets,
      });

      Animated.timing(fadeAnim, { toValue: 1, duration: 350, useNativeDriver: true }).start();
    } catch (e) {
      console.error('Dashboard fetch error:', e);
    } finally {
      if (isRefresh) setRefreshing(false);
      else setLoading(false);
    }
  }, [user, activeBusinessId, fadeAnim]);

  useFocusEffect(
    useCallback(() => {
      fetchStats();
    }, [fetchStats])
  );

  useEffect(() => {
    if (refreshKey > 0) fetchStats();
  }, [refreshKey, fetchStats]);

  const budgetPercent =
    stats.budgetLimit > 0
      ? Math.min(Math.round((stats.budgetSpent / stats.budgetLimit) * 100), 100)
      : 0;

  if (!activeBusinessId) {
    return (
      <View style={styles.noBusinessContainer}>
        <Ionicons name="business-outline" size={64} color={t.colors.medium} />
        <Text style={styles.noBusinessTitle}>No businesses yet</Text>
        <Text style={styles.noBusinessSub}>Add a business to start tracking</Text>
        <PressableScale onPress={openAddBusinessModal} style={styles.noBusinessBtn}>
          <Text style={styles.noBusinessBtnText}>Add Business</Text>
        </PressableScale>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={t.colors.background} />
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <SkeletonPulse style={styles.skeletonHero} />
          <View style={styles.statsGrid}>
            <SkeletonPulse style={styles.skeletonStatCard} />
            <SkeletonPulse style={styles.skeletonStatCard} delay={200} />
          </View>
          <View style={styles.statsGrid}>
            <SkeletonPulse style={styles.skeletonStatCard} delay={400} />
            <SkeletonPulse style={styles.skeletonStatCard} delay={600} />
          </View>
          <SkeletonPulse style={styles.skeletonSectionHeader} />
          {[...Array(3)].map((_, i) => (
            <SkeletonPulse key={i} style={styles.skeletonTxRow} delay={i * 150} />
          ))}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.background} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchStats(true)} />
        }
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={{ opacity: fadeAnim }}>
          {/* Cash Collected vs Utang Hero */}
          <View style={styles.heroCard}>
            <Text style={styles.heroLabel}>Net Cash Collected</Text>
            <Text style={styles.heroValue}>{formatCurrency(stats.cashBalance)}</Text>
            <View style={styles.metricRow}>
              <View style={[styles.metricChip, { backgroundColor: t.colors.successLight }]}>
                <Ionicons name="arrow-up" size={14} color={t.colors.success} />
                <Text style={[styles.metricText, { color: t.colors.success }]}>
                  +{formatCurrency(stats.collectedIncome)}
                </Text>
              </View>
              <View style={[styles.metricChip, { backgroundColor: t.colors.dangerLight }]}>
                <Ionicons name="arrow-down" size={14} color={t.colors.danger} />
                <Text style={[styles.metricText, { color: t.colors.danger }]}>
                  -{formatCurrency(stats.expenses)}
                </Text>
              </View>
            </View>
          </View>

          {/* Lista / Utang Quick Banner */}
          <PressableScale
            style={styles.utangBanner}
            onPress={() => onOpenUtang?.()}
          >
            <View style={styles.utangBannerLeft}>
              <View style={styles.utangIconBox}>
                <Ionicons name="book-outline" size={20} color={t.colors.secondary} />
              </View>
              <View>
                <Text style={styles.utangBannerTitle}>Lista / Utang (Collectibles)</Text>
                <Text style={styles.utangBannerSub}>
                  {stats.utangCount > 0
                    ? `${stats.utangCount} unpaid customer account(s) — tap to collect`
                    : 'All customer credit settled — tap to view ledger'}
                </Text>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.utangBannerAmount}>
                {formatCurrency(stats.uncollectedUtang)}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={t.colors.medium} />
            </View>
          </PressableScale>

          {/* Wallet / Drawer Reconciliation Split */}
          <View style={styles.walletCard}>
            <Text style={styles.walletTitle}>Cash & E-Wallet Drawer</Text>
            <View style={styles.walletGrid}>
              {PAYMENT_METHODS.map((method) => {
                const netVal = stats.wallets[method]?.net || 0;
                return (
                  <View key={method} style={styles.walletPill}>
                    <Text style={styles.walletMethod}>{method}</Text>
                    <Text
                      style={[
                        styles.walletAmt,
                        { color: netVal < 0 ? t.colors.danger : t.colors.dark },
                      ]}
                      numberOfLines={1}
                    >
                      {formatCurrency(netVal)}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.statsGrid}>
            <PressableScale
              style={styles.statCard}
              onPress={() => navigation?.navigate?.('Stock')}
            >
              <View style={[styles.statIcon, { backgroundColor: t.colors.primaryLight }]}>
                <Ionicons name="cube-outline" size={20} color={t.colors.primary} />
              </View>
              <Text style={styles.statLabel}>Stock</Text>
              <Text style={styles.statValue}>{stats.items}</Text>
              {stats.lowStock > 0 && <Text style={styles.statSub}>{stats.lowStock} low</Text>}
            </PressableScale>
            <PressableScale
              style={styles.statCard}
              onPress={() => navigation?.navigate?.('Insights')}
            >
              <View style={[styles.statIcon, { backgroundColor: t.colors.secondaryLight }]}>
                <Ionicons name="wallet-outline" size={20} color={t.colors.secondary} />
              </View>
              <Text style={styles.statLabel}>Month Budget</Text>
              <Text style={styles.statValue}>{budgetPercent}%</Text>
              <Text style={styles.statSub}>
                {formatCurrency(stats.budgetSpent)} / {formatCurrency(stats.budgetLimit)}
              </Text>
            </PressableScale>
          </View>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Activity</Text>
            <PressableScale onPress={() => navigation?.navigate?.('Transactions')}>
              <Text style={styles.viewAll}>View All</Text>
            </PressableScale>
          </View>
          {recentTransactions.length > 0 ? (
            recentTransactions.map((tx) => {
              const utangDue =
                tx.type === 'sale' ? getSaleCollectionBreakdown(tx).balanceDue : 0;
              return (
                <View key={tx.id} style={styles.txCard}>
                  <View
                    style={[
                      styles.txIcon,
                      {
                        backgroundColor:
                          tx.type === 'sale'
                            ? utangDue > 0
                              ? t.colors.secondaryLight
                              : t.colors.successLight
                            : t.colors.dangerLight,
                      },
                    ]}
                  >
                    <Ionicons
                      name={tx.type === 'sale' ? 'arrow-up-circle' : 'arrow-down-circle'}
                      size={18}
                      color={
                        tx.type === 'sale'
                          ? utangDue > 0
                            ? t.colors.secondary
                            : t.colors.success
                          : t.colors.danger
                      }
                    />
                  </View>
                  <View style={styles.txInfo}>
                    <Text style={styles.txName} numberOfLines={1}>
                      {tx.description}
                    </Text>
                    <Text style={styles.txMeta}>
                      {formatDate(tx.date)} • {tx.payment_method || 'Cash'}
                      {utangDue > 0 ? ` • Utang (${tx.customer_name || 'Customer'})` : ''}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.txAmount,
                      {
                        color:
                          tx.type === 'sale'
                            ? utangDue > 0
                              ? t.colors.secondary
                              : t.colors.success
                            : t.colors.danger,
                      },
                    ]}
                  >
                    {tx.type === 'sale' ? '+' : '-'}
                    {formatCurrency(tx.amount)}
                  </Text>
                </View>
              );
            })
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="receipt-outline" size={40} color={t.colors.medium} />
              <Text style={styles.emptyText}>No transactions yet</Text>
              <Text style={styles.emptySub}>Tap + to add your first</Text>
            </View>
          )}
        </Animated.View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: t.colors.background },
  scroll: { padding: t.spacing.lg, paddingBottom: 30 },
  heroCard: { backgroundColor: t.colors.surface, borderRadius: 24, borderWidth: 1, borderColor: t.colors.border, padding: 22, marginBottom: t.spacing.md, ...t.shadows.xl },
  heroLabel: { fontSize: 13, fontFamily: t.typography.bodyMedium, fontWeight: '500', color: t.colors.medium, marginBottom: 6 },
  heroValue: { fontSize: 34, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  metricRow: { flexDirection: 'row', gap: t.spacing.md, marginTop: t.spacing.md, flexWrap: 'wrap' },
  metricChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: t.radius.pill },
  metricText: { fontSize: 13, fontFamily: t.typography.bodySemiBold, fontWeight: '600' },
  utangBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.colors.surface, borderRadius: 18, borderWidth: 1, borderColor: `${t.colors.secondary}55`, padding: t.spacing.lg, marginBottom: t.spacing.md, ...t.shadows.sm },
  utangBannerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, marginRight: 8 },
  utangIconBox: { width: 42, height: 42, borderRadius: 12, backgroundColor: t.colors.secondaryLight, justifyContent: 'center', alignItems: 'center' },
  utangBannerTitle: { fontSize: 14, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  utangBannerSub: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 2 },
  utangBannerAmount: { fontSize: 16, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.secondary },
  walletCard: { backgroundColor: t.colors.surface, borderRadius: 18, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, marginBottom: t.spacing.md, ...t.shadows.sm },
  walletTitle: { fontSize: 12, fontFamily: t.typography.bodyBold, color: t.colors.medium, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  walletGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  walletPill: { flex: 1, minWidth: '46%', backgroundColor: t.colors.background, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: t.colors.border },
  walletMethod: { fontSize: 11, fontFamily: t.typography.bodySemiBold, color: t.colors.medium },
  walletAmt: { fontSize: 14, fontFamily: t.typography.heading, fontWeight: '800', marginTop: 2 },
  statsGrid: { flexDirection: 'row', gap: t.spacing.md, marginBottom: t.spacing.md },
  statCard: { flex: 1, backgroundColor: t.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, ...t.shadows.md },
  statIcon: { width: 42, height: 42, borderRadius: 13, justifyContent: 'center', alignItems: 'center', marginBottom: t.spacing.sm },
  statLabel: { fontSize: 12, fontFamily: t.typography.bodyMedium, fontWeight: '500', color: t.colors.medium, marginBottom: 2 },
  statValue: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  statSub: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 2 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: t.spacing.md, marginTop: t.spacing.md },
  sectionTitle: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  viewAll: { fontSize: 14, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.primary },
  txCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: t.colors.surface, borderRadius: 16, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, marginBottom: t.spacing.sm, ...t.shadows.sm },
  txIcon: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: t.spacing.md },
  txInfo: { flex: 1 },
  txName: { fontSize: 15, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.dark },
  txMeta: { fontSize: 12, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 2 },
  txAmount: { fontSize: 15, fontFamily: t.typography.heading, fontWeight: '800' },
  emptyState: { alignItems: 'center', paddingVertical: 32 },
  emptyText: { fontSize: 14, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 12 },
  emptySub: { fontSize: 12, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 4 },
  noBusinessContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: t.colors.background },
  noBusinessTitle: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginTop: 16 },
  noBusinessSub: { fontSize: 14, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 4 },
  noBusinessBtn: { backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: 14, paddingHorizontal: 24, marginTop: 20 },
  noBusinessBtnText: { color: t.colors.white, fontSize: 16, fontFamily: t.typography.bodySemiBold, fontWeight: '600' },
  skeletonBlock: { backgroundColor: t.colors.border, borderRadius: 8 },
  skeletonHero: { height: 160, borderRadius: 24, marginBottom: t.spacing.lg },
  skeletonStatCard: { flex: 1, height: 110, borderRadius: 20 },
  skeletonSectionHeader: { height: 24, width: '40%', marginTop: t.spacing.xl, marginBottom: t.spacing.lg },
  skeletonTxRow: { height: 70, borderRadius: 16, marginBottom: t.spacing.sm },
});

export default DashboardScreen;
