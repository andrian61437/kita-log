import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet, StatusBar, TouchableOpacity,
  Dimensions, TextInput, RefreshControl, ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import {
  addDocument,
  updateDocument,
  getDocuments,
  deleteDocument,
} from '../services/firestoreService';
import { t } from '../styles/designSystem';
import Modal from '../components/Modal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import Toast from '../components/Toast';
import CustomLineChart from '../components/CustomLineChart';
import { useFormat } from '../utils/format';
import { getCurrentMonthString, getMonthStartString } from '../utils/dateUtils';
import {
  computeProfitAndProductAnalytics,
  computeWalletBreakdown,
  PAYMENT_METHODS,
} from '../utils/analyticsUtils';

const screenWidth = Dimensions.get('window').width;
const CHART_WIDTH = Math.max(screenWidth - 80, 240);
const BUDGET_CATEGORIES = ['Supplies', 'Rent & Utilities', 'Marketing', 'Travel', 'Subscriptions', 'Other'];
const CHART_PLACEHOLDER = {
  labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  sales: [0, 0, 0, 0, 0, 0, 0],
  expenses: [0, 0, 0, 0, 0, 0, 0],
};

const InsightsScreen = ({ refreshKey }) => {
  const { user, activeBusinessId } = useAuth();
  const { formatCurrency } = useFormat();
  const [tab, setTab] = useState('analytics'); // 'analytics' | 'profit' | 'budgets'
  const [stats, setStats] = useState({ sales: 0, expenses: 0, dailyData: CHART_PLACEHOLDER });
  const [profitStats, setProfitStats] = useState(null);
  const [wallets, setWallets] = useState(computeWalletBreakdown([]));
  const [budgets, setBudgets] = useState([]);
  const [rawBudgetDocs, setRawBudgetDocs] = useState([]);
  const [budgetModal, setBudgetModal] = useState(false);
  const [budgetForm, setBudgetForm] = useState({ category_id: BUDGET_CATEGORIES[0], amount: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ visible: false, message: '', type: 'success' });

  const showToast = (msg, type = 'success') => setToast({ visible: true, message: msg, type });

  const fetchInsights = useCallback(async (isRefresh = false) => {
    if (!user || !activeBusinessId) {
      setLoading(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const monthStr = getCurrentMonthString();
      const monthStart = getMonthStartString();

      const [txDocs, invDocs, bDocs] = await Promise.all([
        getDocuments(
          'transactions',
          [
            { field: 'business_id', operator: '==', value: activeBusinessId },
            { field: 'date', operator: '>=', value: monthStart },
          ],
          { orderByField: 'date', orderDirection: 'desc' }
        ),
        getDocuments('inventory', [
          { field: 'business_id', operator: '==', value: activeBusinessId },
        ]),
        getDocuments('budgets', [
          { field: 'business_id', operator: '==', value: activeBusinessId },
          { field: 'month', operator: '==', value: monthStr },
        ]),
      ]);

      let sales = 0;
      let expenses = 0;
      const dMap = {};
      const spentMap = {};

      txDocs.forEach((d) => {
        const amt = Number(d.amount) || 0;
        if (d.type === 'sale') {
          sales += amt;
        } else {
          expenses += amt;
          const cat = BUDGET_CATEGORIES.includes(d.category_id) ? d.category_id : 'Other';
          spentMap[cat] = (spentMap[cat] || 0) + amt;
        }
        const dayLabel = d.date ? String(d.date).substring(5) : '';
        if (dayLabel) {
          if (!dMap[dayLabel]) dMap[dayLabel] = { sales: 0, expenses: 0 };
          if (d.type === 'sale') dMap[dayLabel].sales += amt;
          else dMap[dayLabel].expenses += amt;
        }
      });

      const sDays = Object.keys(dMap).sort();
      setStats({
        sales,
        expenses,
        dailyData: sDays.length
          ? {
              labels: sDays,
              sales: sDays.map((dayKey) => dMap[dayKey].sales),
              expenses: sDays.map((dayKey) => dMap[dayKey].expenses),
            }
          : CHART_PLACEHOLDER,
      });

      setProfitStats(computeProfitAndProductAnalytics(txDocs, invDocs));
      setWallets(computeWalletBreakdown(txDocs));

      setRawBudgetDocs(bDocs);
      setBudgets(
        BUDGET_CATEGORIES.map((cat) => {
          const matching = bDocs.filter((b) => b.category_id === cat);
          const latest = matching[matching.length - 1];
          return {
            id: latest?.id || null,
            allIds: matching.map((m) => m.id),
            name: cat,
            limit: Number(latest?.amount) || 0,
            spent: spentMap[cat] || 0,
          };
        })
      );
    } finally {
      if (isRefresh) setRefreshing(false);
      else setLoading(false);
    }
  }, [user, activeBusinessId]);

  useFocusEffect(
    useCallback(() => {
      fetchInsights();
    }, [fetchInsights])
  );

  useEffect(() => {
    if (refreshKey > 0) fetchInsights();
  }, [refreshKey, fetchInsights]);

  const handleSaveBudget = async () => {
    const amt = parseFloat(budgetForm.amount);
    if (!budgetForm.category_id || Number.isNaN(amt) || amt <= 0) {
      showToast('Enter a valid budget amount', 'error');
      return;
    }
    const monthStr = getCurrentMonthString();
    const nowIso = new Date().toISOString();

    try {
      const existing = rawBudgetDocs.find((b) => b.category_id === budgetForm.category_id);
      if (existing) {
        await updateDocument('budgets', existing.id, {
          business_id: activeBusinessId,
          category_id: budgetForm.category_id,
          month: monthStr,
          amount: amt,
          created_at: existing.created_at || nowIso,
          updated_at: nowIso,
        });
        showToast('Budget updated', 'success');
      } else {
        await addDocument('budgets', {
          business_id: activeBusinessId,
          category_id: budgetForm.category_id,
          month: monthStr,
          amount: amt,
          created_at: nowIso,
        });
        showToast('Budget added', 'success');
      }
      setBudgetModal(false);
      setBudgetForm({ category_id: BUDGET_CATEGORIES[0], amount: '' });
      fetchInsights();
    } catch {
      showToast('Failed to save budget', 'error');
    }
  };

  const confirmDeleteBudget = async () => {
    if (!deleteTarget) return;
    try {
      const ids = deleteTarget.allIds?.length ? deleteTarget.allIds : [deleteTarget.id];
      for (const docId of ids) {
        if (docId) await deleteDocument('budgets', docId);
      }
      setDeleteTarget(null);
      showToast('Budget deleted', 'success');
      fetchInsights();
    } catch {
      showToast('Failed to delete budget', 'error');
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={t.colors.primary} />
      </View>
    );
  }

  const totalBudgetLimit = budgets.reduce((s, b) => s + b.limit, 0);
  const totalBudgetSpent = budgets
    .filter((b) => b.limit > 0)
    .reduce((s, b) => s + b.spent, 0);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.background} />
      <View style={styles.tabRow}>
        {[
          { key: 'analytics', label: 'Overview' },
          { key: 'profit', label: 'Profit & Items' },
          { key: 'budgets', label: 'Budgets' },
        ].map((item) => (
          <TouchableOpacity
            key={item.key}
            style={[styles.tab, tab === item.key && styles.tabActive]}
            onPress={() => setTab(item.key)}
          >
            <Text style={[styles.tabText, tab === item.key && styles.tabTextActive]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchInsights(true)} />
        }
      >
        {tab === 'analytics' && (
          <>
            <View style={styles.heroCard}>
              <Text style={styles.heroLabel}>This Month</Text>
              <View style={styles.heroRow}>
                <View style={styles.heroStat}>
                  <Text style={styles.heroVal}>{formatCurrency(stats.sales)}</Text>
                  <Text style={styles.heroMeta}>Gross Sales</Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroStat}>
                  <Text style={styles.heroVal}>{formatCurrency(stats.expenses)}</Text>
                  <Text style={styles.heroMeta}>Expenses</Text>
                </View>
              </View>
            </View>

            <View style={styles.chartCard}>
              <Text style={styles.chartTitle}>Month Wallet Net (Cash vs E-Wallet)</Text>
              <View style={styles.walletGrid}>
                {PAYMENT_METHODS.map((m) => (
                  <View key={m} style={styles.walletBox}>
                    <Text style={styles.walletName}>{m}</Text>
                    <Text style={styles.walletVal}>
                      {formatCurrency(wallets[m]?.net || 0)}
                    </Text>
                    <Text style={styles.walletSub}>
                      +{formatCurrency(wallets[m]?.inflows || 0)} / -
                      {formatCurrency(wallets[m]?.outflows || 0)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={[styles.chartCard, { marginTop: t.spacing.md }]}>
              <Text style={styles.chartTitle}>Revenue vs Expenses (Last 7 Active Days)</Text>
              <CustomLineChart
                labels={stats.dailyData.labels.slice(-7)}
                sales={stats.dailyData.sales.slice(-7)}
                expenses={stats.dailyData.expenses.slice(-7)}
                width={CHART_WIDTH}
                height={220}
              />
            </View>
          </>
        )}

        {tab === 'profit' && profitStats && (
          <>
            <View style={[styles.heroCard, { backgroundColor: t.colors.success }]}>
              <Text style={styles.heroLabel}>
                Gross Margin: {profitStats.grossMarginPct}%
              </Text>
              <Text style={styles.profitBigVal}>
                {formatCurrency(profitStats.netProfit)}
              </Text>
              <Text style={styles.heroMeta}>True Net Profit (After COGS & Operating Expenses)</Text>
            </View>

            <View style={styles.profitBreakdownCard}>
              <View style={styles.profitLine}>
                <Text style={styles.profitLineLabel}>Gross Sales Revenue</Text>
                <Text style={styles.profitLineVal}>
                  {formatCurrency(profitStats.grossRevenue)}
                </Text>
              </View>
              <View style={styles.profitLine}>
                <Text style={styles.profitLineLabel}>Cost of Goods Sold (COGS)</Text>
                <Text style={[styles.profitLineVal, { color: t.colors.danger }]}>
                  -{formatCurrency(profitStats.totalCogs)}
                </Text>
              </View>
              <View style={styles.profitLine}>
                <Text style={styles.profitLineLabel}>Gross Profit</Text>
                <Text style={[styles.profitLineVal, { color: t.colors.success }]}>
                  {formatCurrency(profitStats.grossProfit)}
                </Text>
              </View>
              <View style={styles.profitLine}>
                <Text style={styles.profitLineLabel}>Operating Expenses</Text>
                <Text style={[styles.profitLineVal, { color: t.colors.danger }]}>
                  -{formatCurrency(profitStats.operatingExpenses)}
                </Text>
              </View>
              <View style={[styles.profitLine, { borderBottomWidth: 0 }]}>
                <Text style={styles.profitLineLabel}>Uncollected Utang</Text>
                <Text style={[styles.profitLineVal, { color: t.colors.secondary }]}>
                  {formatCurrency(profitStats.uncollectedUtang)}
                </Text>
              </View>
            </View>

            <View style={styles.listCard}>
              <Text style={styles.chartTitle}>Top 5 Best-Sellers (By Profit)</Text>
              {profitStats.topSellers.length === 0 ? (
                <Text style={styles.emptySmall}>
                  Record itemized cart sales to see product profit rankings.
                </Text>
              ) : (
                profitStats.topSellers.map((item, idx) => (
                  <View key={`${item.item_id || item.name}_${idx}`} style={styles.rankRow}>
                    <View style={styles.rankBadge}>
                      <Text style={styles.rankBadgeText}>#{idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rankName}>{item.name}</Text>
                      <Text style={styles.rankMeta}>
                        {item.unitsSold} sold • Rev {formatCurrency(item.revenue)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.rankProfit}>+{formatCurrency(item.profit)}</Text>
                      <Text style={styles.rankMeta}>profit</Text>
                    </View>
                  </View>
                ))
              )}
            </View>

            <View style={styles.listCard}>
              <Text style={styles.chartTitle}>Slow-Moving / Unsold Stock</Text>
              {profitStats.slowMovers.length === 0 ? (
                <Text style={styles.emptySmall}>
                  Every in-stock product has recorded sales this month!
                </Text>
              ) : (
                profitStats.slowMovers.map((item) => (
                  <View key={item.id} style={styles.rankRow}>
                    <Ionicons name="hourglass-outline" size={18} color={t.colors.warning} />
                    <View style={{ flex: 1, marginLeft: 8 }}>
                      <Text style={styles.rankName}>{item.name}</Text>
                      <Text style={styles.rankMeta}>
                        {item.stock} {item.unit} unsold this month
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.rankProfit, { color: t.colors.warning }]}>
                        {formatCurrency(item.tiedCapital)}
                      </Text>
                      <Text style={styles.rankMeta}>capital tied</Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          </>
        )}

        {tab === 'budgets' && (
          <>
            <View style={styles.budgetHeaderRow}>
              <Text style={styles.sectionTitle}>Monthly Budgets</Text>
              <TouchableOpacity style={styles.addBudgetBtn} onPress={() => setBudgetModal(true)}>
                <Ionicons name="add" size={18} color={t.colors.white} />
                <Text style={styles.addBudgetText}>Set Budget</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.healthCard}>
              <Text style={styles.healthLabel}>Budget Health</Text>
              <Text style={styles.healthValue}>
                {formatCurrency(totalBudgetLimit - totalBudgetSpent)}
              </Text>
              <Text style={styles.healthMeta}>Remaining Across Budgeted Categories</Text>
            </View>
            {budgets.filter((b) => b.limit > 0).length === 0 && (
              <View style={styles.placeholderBanner}>
                <Ionicons name="wallet-outline" size={32} color={t.colors.secondary} />
                <Text style={styles.placeholderTitle}>No Budgets Set</Text>
                <Text style={styles.placeholderDesc}>
                  Tap Set Budget to add monthly category limits.
                </Text>
              </View>
            )}
            {budgets.map((b) => {
              if (b.limit === 0) return null;
              const rawPct = Math.round((b.spent / b.limit) * 100);
              const barPct = Math.min(rawPct, 100);
              const over = b.spent > b.limit;
              return (
                <TouchableOpacity
                  key={b.name}
                  style={styles.budgetCard}
                  onPress={() => {
                    setBudgetForm({ category_id: b.name, amount: String(b.limit) });
                    setBudgetModal(true);
                  }}
                  onLongPress={() => setDeleteTarget(b)}
                >
                  <View style={styles.budgetHeader}>
                    <Text style={styles.budgetName}>{b.name}</Text>
                    <Text
                      style={[
                        styles.budgetPct,
                        { color: over ? t.colors.danger : t.colors.primary },
                      ]}
                    >
                      {rawPct}%
                    </Text>
                  </View>
                  <View style={styles.progressBar}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${barPct}%`,
                          backgroundColor: over ? t.colors.danger : t.colors.primary,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.budgetFooter}>
                    <Text style={styles.budgetMeta}>
                      {formatCurrency(b.spent)} of {formatCurrency(b.limit)}
                    </Text>
                    <TouchableOpacity
                      onPress={() => setDeleteTarget(b)}
                      style={styles.deleteChip}
                    >
                      <Ionicons name="trash-outline" size={13} color={t.colors.danger} />
                      <Text style={styles.deleteChipText}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })}
          </>
        )}
      </ScrollView>

      <Modal
        visible={budgetModal}
        onClose={() => setBudgetModal(false)}
        title="Set Monthly Budget"
      >
        <View style={styles.modalContent}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipRow}>
                {BUDGET_CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.chip, budgetForm.category_id === c && styles.chipActive]}
                    onPress={() => {
                      const existing = budgets.find((b) => b.name === c);
                      setBudgetForm({
                        category_id: c,
                        amount:
                          existing && existing.limit > 0
                            ? String(existing.limit)
                            : budgetForm.amount,
                      });
                    }}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        budgetForm.category_id === c && styles.chipTextActive,
                      ]}
                    >
                      {c}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Budget Limit</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              value={budgetForm.amount}
              onChangeText={(x) => setBudgetForm({ ...budgetForm, amount: x })}
              placeholder="0.00"
              placeholderTextColor={t.colors.medium}
            />
          </View>
          <TouchableOpacity style={styles.saveBtn} onPress={handleSaveBudget}>
            <Text style={styles.saveText}>Save Budget</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      <ConfirmDeleteModal
        visible={!!deleteTarget}
        title="Delete Budget"
        message={`Remove the monthly budget for "${deleteTarget?.name}"?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteBudget}
      />

      <Toast
        message={toast.message}
        visible={toast.visible}
        type={toast.type}
        onHide={() => setToast({ ...toast, visible: false })}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: t.colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: t.colors.background },
  tabRow: { flexDirection: 'row', margin: t.spacing.lg, marginBottom: 0, backgroundColor: t.colors.surface, borderRadius: t.radius.button, padding: 4, borderWidth: 1, borderColor: t.colors.border },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: t.radius.input },
  tabActive: { backgroundColor: t.colors.primary },
  tabText: { fontSize: 13, fontFamily: t.typography.bodySemiBold, color: t.colors.medium },
  tabTextActive: { color: t.colors.white },
  scroll: { padding: t.spacing.lg, paddingBottom: 40 },
  heroCard: { backgroundColor: t.colors.primary, borderRadius: 24, padding: t.spacing.xxl, marginBottom: t.spacing.lg, alignItems: 'center' },
  heroLabel: { fontSize: 13, fontFamily: t.typography.bodyMedium, color: t.colors.white, opacity: 0.9, marginBottom: t.spacing.sm },
  profitBigVal: { fontSize: 32, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.white, marginBottom: 4 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.xxl, marginTop: 6 },
  heroStat: { alignItems: 'center' },
  heroVal: { fontSize: 22, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.white },
  heroMeta: { fontSize: 12, fontFamily: t.typography.body, color: t.colors.white, opacity: 0.85, marginTop: 4, textAlign: 'center' },
  heroDivider: { width: 1, height: 40, backgroundColor: t.colors.white, opacity: 0.3 },
  walletGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  walletBox: { flex: 1, minWidth: '46%', backgroundColor: t.colors.background, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: t.colors.border },
  walletName: { fontSize: 12, fontFamily: t.typography.bodyBold, color: t.colors.medium },
  walletVal: { fontSize: 16, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginTop: 2 },
  walletSub: { fontSize: 10, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 2 },
  profitBreakdownCard: { backgroundColor: t.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, marginBottom: t.spacing.md, ...t.shadows.sm },
  profitLine: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  profitLineLabel: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium },
  profitLineVal: { fontSize: 14, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  listCard: { backgroundColor: t.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, marginBottom: t.spacing.md, ...t.shadows.sm },
  emptySmall: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium },
  rankRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  rankBadge: { width: 28, height: 28, borderRadius: 14, backgroundColor: t.colors.primaryLight, justifyContent: 'center', alignItems: 'center', marginRight: 10 },
  rankBadgeText: { fontSize: 12, fontFamily: t.typography.bodyBold, color: t.colors.primary },
  rankName: { fontSize: 14, fontFamily: t.typography.bodySemiBold, color: t.colors.dark },
  rankMeta: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium },
  rankProfit: { fontSize: 14, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.success },
  placeholderBanner: { backgroundColor: t.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.xxl, alignItems: 'center', marginBottom: t.spacing.lg, ...t.shadows.sm },
  placeholderTitle: { fontSize: 16, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginTop: t.spacing.md },
  placeholderDesc: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium, textAlign: 'center', marginTop: t.spacing.sm },
  chartCard: { backgroundColor: t.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, ...t.shadows.sm, overflow: 'hidden' },
  chartTitle: { fontSize: 15, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginBottom: t.spacing.md },
  budgetHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: t.spacing.lg },
  sectionTitle: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  addBudgetBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: t.colors.primary, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm, borderRadius: t.radius.button },
  addBudgetText: { color: t.colors.white, fontSize: 14, fontFamily: t.typography.bodySemiBold },
  healthCard: { backgroundColor: t.colors.primary, borderRadius: 24, padding: t.spacing.xxl, marginBottom: t.spacing.lg, alignItems: 'center' },
  healthLabel: { fontSize: 13, fontFamily: t.typography.bodyMedium, color: t.colors.white, opacity: 0.8 },
  healthValue: { fontSize: 32, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.white, marginTop: t.spacing.sm },
  healthMeta: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.white, opacity: 0.7, marginTop: 4 },
  budgetCard: { backgroundColor: t.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, marginBottom: t.spacing.md, ...t.shadows.sm },
  budgetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: t.spacing.md },
  budgetName: { fontSize: 15, fontFamily: t.typography.bodySemiBold, color: t.colors.dark },
  budgetPct: { fontSize: 14, fontFamily: t.typography.heading, fontWeight: '800' },
  progressBar: { height: 10, backgroundColor: t.colors.border, borderRadius: t.radius.pill, overflow: 'hidden', marginBottom: t.spacing.sm },
  progressFill: { height: '100%', borderRadius: t.radius.pill },
  budgetFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  budgetMeta: { fontSize: 12, fontFamily: t.typography.body, color: t.colors.medium },
  deleteChip: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4 },
  deleteChipText: { fontSize: 11, fontFamily: t.typography.bodySemiBold, color: t.colors.danger },
  modalContent: { marginTop: t.spacing.sm },
  inputGroup: { marginBottom: t.spacing.lg },
  label: { fontSize: 12, fontFamily: t.typography.bodyBold, fontWeight: '700', color: t.colors.medium, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: t.spacing.sm },
  input: { backgroundColor: t.colors.background, borderRadius: t.radius.input, borderWidth: 1.5, borderColor: t.colors.border, paddingHorizontal: t.spacing.lg, paddingVertical: 0, textAlignVertical: 'center', fontSize: 15, fontFamily: t.typography.body, color: t.colors.dark, height: 48 },
  chipRow: { flexDirection: 'row', gap: t.spacing.sm },
  chip: { paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderRadius: t.radius.pill, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border },
  chipActive: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  chipText: { fontSize: 12, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  chipTextActive: { color: t.colors.white },
  saveBtn: { backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: 14, alignItems: 'center', marginTop: t.spacing.sm },
  saveText: { color: t.colors.white, fontSize: 16, fontFamily: t.typography.bodySemiBold },
});

export default InsightsScreen;
