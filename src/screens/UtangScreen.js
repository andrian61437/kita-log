import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
  TextInput,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { getDocuments, updateDocument } from '../services/firestoreService';
import { t } from '../styles/designSystem';
import Modal from '../components/Modal';
import Toast from '../components/Toast';
import { useFormat } from '../utils/format';
import { getLocalDateString } from '../utils/dateUtils';
import {
  getSaleCollectionBreakdown,
  PAYMENT_METHODS,
} from '../utils/analyticsUtils';

const FILTERS = [
  { key: 'active', label: 'Active Utang' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'settled', label: 'Settled' },
];

const UtangScreen = ({ onClose, navigation }) => {
  const { user, activeBusinessId } = useAuth();
  const { formatCurrency, formatDate } = useFormat();
  const [utangRecords, setUtangRecords] = useState([]);
  const [filter, setFilter] = useState('active');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payTarget, setPayTarget] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [savingPayment, setSavingPayment] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '', type: 'success' });

  const showToast = (msg, type = 'success') => setToast({ visible: true, message: msg, type });

  const handleClose = () => {
    if (onClose) onClose();
    else navigation?.goBack?.();
  };

  const fetchUtang = useCallback(async (isRefresh = false) => {
    if (!user || !activeBusinessId) {
      setLoading(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const sales = await getDocuments(
        'transactions',
        [
          { field: 'business_id', operator: '==', value: activeBusinessId },
          { field: 'type', operator: '==', value: 'sale' },
        ],
        { orderByField: 'date', orderDirection: 'desc', limit: 400 }
      );

      const creditSales = sales.filter(
        (tx) =>
          tx.is_utang === true ||
          tx.payment_status === 'unpaid' ||
          tx.payment_status === 'partial' ||
          (Number(tx.balance_due) || 0) > 0
      );
      setUtangRecords(creditSales);
    } finally {
      if (isRefresh) setRefreshing(false);
      else setLoading(false);
    }
  }, [user, activeBusinessId]);

  useFocusEffect(
    useCallback(() => {
      fetchUtang();
    }, [fetchUtang])
  );

  const today = getLocalDateString();

  const enriched = utangRecords.map((tx) => {
    const breakdown = getSaleCollectionBreakdown(tx);
    const isOverdue =
      breakdown.balanceDue > 0 && Boolean(tx.due_date) && tx.due_date < today;
    return {
      ...tx,
      _collected: breakdown.collected,
      _balanceDue: breakdown.balanceDue,
      _isOverdue: isOverdue,
    };
  });

  const totalCollectible = enriched.reduce((s, r) => s + r._balanceDue, 0);
  const totalOverdue = enriched
    .filter((r) => r._isOverdue)
    .reduce((s, r) => s + r._balanceDue, 0);
  const activeCount = enriched.filter((r) => r._balanceDue > 0).length;

  const visibleList = enriched.filter((r) => {
    if (filter === 'active' && r._balanceDue <= 0) return false;
    if (filter === 'overdue' && !r._isOverdue) return false;
    if (filter === 'settled' && r._balanceDue > 0) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        r.customer_name?.toLowerCase().includes(q) ||
        r.customer_phone?.toLowerCase().includes(q) ||
        r.description?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openPaymentModal = (record, full = false) => {
    setPayTarget(record);
    setPayAmount(full ? String(record._balanceDue) : '');
    setPayMethod('Cash');
  };

  const handleRecordPayment = async () => {
    if (!payTarget || savingPayment) return;
    const amt = parseFloat(payAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      showToast('Enter a valid payment amount', 'error');
      return;
    }
    if (amt > payTarget._balanceDue + 0.01) {
      showToast('Amount exceeds remaining balance due', 'error');
      return;
    }

    setSavingPayment(true);
    try {
      const nowIso = new Date().toISOString();
      const applied = Math.min(amt, payTarget._balanceDue);
      const newPaid = Math.round((payTarget._collected + applied) * 100) / 100;
      const newBalance = Math.max(
        0,
        Math.round((Number(payTarget.amount) - newPaid) * 100) / 100
      );
      const newStatus = newBalance <= 0.005 ? 'paid' : 'partial';
      const existingHistory = Array.isArray(payTarget.payment_history)
        ? payTarget.payment_history
        : payTarget._collected > 0
        ? [
            {
              amount: payTarget._collected,
              method: payTarget.payment_method || 'Cash',
              date: payTarget.date,
              timestamp: payTarget.created_at || nowIso,
            },
          ]
        : [];

      const updatedHistory = [
        ...existingHistory,
        {
          amount: applied,
          method: payMethod,
          date: today,
          timestamp: nowIso,
        },
      ].slice(-100);

      await updateDocument('transactions', payTarget.id, {
        amount_paid: newPaid,
        balance_due: newBalance <= 0.005 ? 0 : newBalance,
        payment_status: newStatus,
        payment_history: updatedHistory,
        updated_at: nowIso,
      });

      setPayTarget(null);
      showToast(
        newStatus === 'paid'
          ? `Utang settled in full via ${payMethod}!`
          : `Recorded ${formatCurrency(applied)} partial payment`,
        'success'
      );
      fetchUtang();
    } catch (e) {
      console.error('Record payment error:', e);
      showToast('Failed to record payment', 'error');
    } finally {
      setSavingPayment(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.surface} />
      <View style={styles.header}>
        <TouchableOpacity onPress={handleClose} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={t.colors.dark} />
        </TouchableOpacity>
        <Text style={styles.title}>Lista / Utang</Text>
        <View style={{ width: 44 }} />
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={t.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={visibleList}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => fetchUtang(true)} />
          }
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <>
              <View style={styles.heroCard}>
                <Text style={styles.heroLabel}>Total Uncollected Utang</Text>
                <Text style={styles.heroValue}>{formatCurrency(totalCollectible)}</Text>
                <View style={styles.heroMetaRow}>
                  <View style={styles.heroPill}>
                    <Text style={styles.heroPillText}>{activeCount} Active</Text>
                  </View>
                  {totalOverdue > 0 && (
                    <View style={[styles.heroPill, styles.overduePill]}>
                      <Text style={styles.overduePillText}>
                        {formatCurrency(totalOverdue)} Overdue
                      </Text>
                    </View>
                  )}
                </View>
              </View>

              <View style={styles.searchWrapper}>
                <Ionicons name="search-outline" size={18} color={t.colors.medium} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search customer name, phone, or item..."
                  placeholderTextColor={t.colors.medium}
                  value={search}
                  onChangeText={setSearch}
                />
                {search.length > 0 && (
                  <TouchableOpacity onPress={() => setSearch('')}>
                    <Ionicons name="close-circle" size={18} color={t.colors.medium} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.filterRow}>
                {FILTERS.map((f) => (
                  <TouchableOpacity
                    key={f.key}
                    style={[styles.filterChip, filter === f.key && styles.filterChipActive]}
                    onPress={() => setFilter(f.key)}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        filter === f.key && styles.filterTextActive,
                      ]}
                    >
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          }
          renderItem={({ item }) => (
            <View style={[styles.card, item._isOverdue && styles.cardOverdue]}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <View style={styles.customerRow}>
                    <Ionicons name="person-circle-outline" size={20} color={t.colors.primary} />
                    <Text style={styles.customerName}>
                      {item.customer_name || 'Walk-in Customer'}
                    </Text>
                    {item._isOverdue && (
                      <View style={styles.overdueBadge}>
                        <Text style={styles.overdueBadgeText}>OVERDUE</Text>
                      </View>
                    )}
                  </View>
                  {item.customer_phone ? (
                    <Text style={styles.phoneText}>{item.customer_phone}</Text>
                  ) : null}
                  <Text style={styles.descText} numberOfLines={2}>
                    {item.description}
                  </Text>
                  <Text style={styles.metaText}>
                    Sale: {formatDate(item.date)}
                    {item.due_date ? ` • Due: ${formatDate(item.due_date)}` : ''}
                  </Text>
                </View>
                <View style={styles.amountCol}>
                  <Text style={styles.dueLabel}>Balance</Text>
                  <Text
                    style={[
                      styles.dueAmount,
                      { color: item._balanceDue > 0 ? t.colors.secondary : t.colors.success },
                    ]}
                  >
                    {formatCurrency(item._balanceDue)}
                  </Text>
                  <Text style={styles.totalSmall}>
                    Paid {formatCurrency(item._collected)} / {formatCurrency(item.amount)}
                  </Text>
                </View>
              </View>

              {item._balanceDue > 0 && (
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={styles.partialBtn}
                    onPress={() => openPaymentModal(item, false)}
                  >
                    <Ionicons name="cash-outline" size={16} color={t.colors.primary} />
                    <Text style={styles.partialBtnText}>Partial Pay</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.settleBtn}
                    onPress={() => openPaymentModal(item, true)}
                  >
                    <Ionicons name="checkmark-circle-outline" size={16} color={t.colors.white} />
                    <Text style={styles.settleBtnText}>Settle Full</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="checkmark-done-circle-outline" size={48} color={t.colors.success} />
              <Text style={styles.emptyTitle}>No records in this view</Text>
              <Text style={styles.emptySub}>
                Mark a sale as "Utang (Unpaid)" or "Partial Pay" when adding a transaction to track
                customer credit here.
              </Text>
            </View>
          }
        />
      )}

      <Modal
        visible={!!payTarget}
        onClose={() => setPayTarget(null)}
        title="Collect Utang Payment"
      >
        {payTarget && (
          <View>
            <Text style={styles.modalCustomer}>
              {payTarget.customer_name || 'Customer'} • Remaining:{' '}
              {formatCurrency(payTarget._balanceDue)}
            </Text>
            <Text style={styles.inputLabel}>Payment Amount</Text>
            <TextInput
              style={styles.modalInput}
              keyboardType="decimal-pad"
              value={payAmount}
              onChangeText={setPayAmount}
              placeholder={String(payTarget._balanceDue)}
              placeholderTextColor={t.colors.medium}
            />
            <Text style={styles.inputLabel}>Received Via</Text>
            <View style={styles.methodRow}>
              {PAYMENT_METHODS.map((pm) => (
                <TouchableOpacity
                  key={pm}
                  style={[styles.pmBtn, payMethod === pm && styles.pmBtnActive]}
                  onPress={() => setPayMethod(pm)}
                >
                  <Text style={[styles.pmBtnText, payMethod === pm && styles.pmBtnTextActive]}>
                    {pm}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={styles.confirmPayBtn}
              onPress={handleRecordPayment}
              disabled={savingPayment}
            >
              {savingPayment ? (
                <ActivityIndicator color={t.colors.white} />
              ) : (
                <Text style={styles.confirmPayText}>Confirm Payment</Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </Modal>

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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.colors.surface, paddingTop: 52, paddingBottom: t.spacing.md, paddingHorizontal: t.spacing.lg, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-start' },
  title: { fontSize: 18, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  loadingBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { padding: t.spacing.lg, paddingBottom: 40 },
  heroCard: { backgroundColor: t.colors.secondary, borderRadius: 22, padding: t.spacing.xxl, marginBottom: t.spacing.md, alignItems: 'center' },
  heroLabel: { fontSize: 13, fontFamily: t.typography.bodyMedium, color: t.colors.white, opacity: 0.9 },
  heroValue: { fontSize: 34, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.white, marginTop: 4 },
  heroMetaRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  heroPill: { backgroundColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: t.radius.pill },
  heroPillText: { color: t.colors.white, fontSize: 12, fontFamily: t.typography.bodySemiBold },
  overduePill: { backgroundColor: t.colors.surface },
  overduePillText: { color: t.colors.danger, fontSize: 12, fontFamily: t.typography.bodyBold },
  searchWrapper: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.colors.surface, borderRadius: t.radius.input, borderWidth: 1, borderColor: t.colors.border, paddingHorizontal: 12, height: 44, marginBottom: t.spacing.md },
  searchInput: { flex: 1, fontSize: 14, fontFamily: t.typography.body, color: t.colors.dark },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: t.spacing.lg },
  filterChip: { flex: 1, paddingVertical: 8, borderRadius: t.radius.pill, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border, alignItems: 'center' },
  filterChipActive: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  filterText: { fontSize: 12, fontFamily: t.typography.bodySemiBold, color: t.colors.medium },
  filterTextActive: { color: t.colors.white },
  card: { backgroundColor: t.colors.surface, borderRadius: 16, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, marginBottom: t.spacing.md, ...t.shadows.sm },
  cardOverdue: { borderColor: `${t.colors.danger}60` },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  customerRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  customerName: { fontSize: 16, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  overdueBadge: { backgroundColor: t.colors.dangerLight, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  overdueBadgeText: { fontSize: 10, fontFamily: t.typography.bodyBold, color: t.colors.danger },
  phoneText: { fontSize: 12, fontFamily: t.typography.body, color: t.colors.primary, marginTop: 2 },
  descText: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.dark, marginTop: 4 },
  metaText: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 4 },
  amountCol: { alignItems: 'flex-end' },
  dueLabel: { fontSize: 10, fontFamily: t.typography.bodyBold, color: t.colors.medium, textTransform: 'uppercase' },
  dueAmount: { fontSize: 18, fontFamily: t.typography.heading, fontWeight: '800', marginTop: 2 },
  totalSmall: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 2 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.colors.border },
  partialBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: t.colors.primaryLight, paddingVertical: 10, borderRadius: t.radius.button },
  partialBtnText: { fontSize: 13, fontFamily: t.typography.bodySemiBold, color: t.colors.primary },
  settleBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: t.colors.success, paddingVertical: 10, borderRadius: t.radius.button },
  settleBtnText: { fontSize: 13, fontFamily: t.typography.bodySemiBold, color: t.colors.white },
  emptyBox: { alignItems: 'center', paddingVertical: 50, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 16, fontFamily: t.typography.bodySemiBold, color: t.colors.dark, marginTop: 12 },
  emptySub: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  modalCustomer: { fontSize: 14, fontFamily: t.typography.bodySemiBold, color: t.colors.dark, marginBottom: 14 },
  inputLabel: { fontSize: 11, fontFamily: t.typography.bodyBold, color: t.colors.medium, textTransform: 'uppercase', marginBottom: 6 },
  modalInput: { backgroundColor: t.colors.background, borderRadius: t.radius.input, borderWidth: 1.5, borderColor: t.colors.border, paddingHorizontal: 12, height: 46, fontSize: 16, fontFamily: t.typography.body, color: t.colors.dark, marginBottom: 14 },
  methodRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  pmBtn: { flex: 1, paddingVertical: 9, borderRadius: t.radius.button, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border, alignItems: 'center' },
  pmBtnActive: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  pmBtnText: { fontSize: 13, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  pmBtnTextActive: { color: t.colors.white, fontFamily: t.typography.bodySemiBold },
  confirmPayBtn: { backgroundColor: t.colors.success, borderRadius: t.radius.button, paddingVertical: 14, alignItems: 'center' },
  confirmPayText: { color: t.colors.white, fontSize: 16, fontFamily: t.typography.bodySemiBold },
});

export default UtangScreen;
