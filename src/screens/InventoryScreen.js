import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet, StatusBar,
  ActivityIndicator, RefreshControl, TextInput, ScrollView, Switch,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../context/AuthContext';
import {
  addDocument,
  updateDocument,
  deleteDocument,
  getDocuments,
} from '../services/firestoreService';
import { t } from '../styles/designSystem';
import Modal from '../components/Modal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import CameraBarcodeModal from '../components/CameraBarcodeModal';
import Toast from '../components/Toast';
import { useFormat } from '../utils/format';
import { getLocalDateString, getLocalTimeString } from '../utils/dateUtils';
import { PAYMENT_METHODS } from '../utils/analyticsUtils';

const CATEGORIES = [
  'Food',
  'Beverages',
  'Snacks',
  'Household',
  'Personal Care',
  'School Supplies',
  'Clothing',
  'Electronics',
  'Medicine',
  'Others',
];
const QUICK_RESTOCK_QTYS = [5, 10, 25, 50];

const InventoryScreen = () => {
  const { user, activeBusinessId, bumpInventoryVersion } = useAuth();
  const { formatCurrency } = useFormat();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // One-Tap Restock Modal State
  const [restockTarget, setRestockTarget] = useState(null);
  const [restockQty, setRestockQty] = useState('10');
  const [restockCost, setRestockCost] = useState('');
  const [restockMethod, setRestockMethod] = useState('Cash');
  const [autoRecordExpense, setAutoRecordExpense] = useState(true);
  const [restocking, setRestocking] = useState(false);

  const [form, setForm] = useState({
    item_name: '',
    category: CATEGORIES[0],
    unit: 'pcs',
    cost_price: '',
    selling_price: '',
    current_stock: '',
    low_stock_threshold: '5',
    barcode: '',
  });
  const [toast, setToast] = useState({ visible: false, message: '', type: 'success' });

  const showToast = (msg, type = 'success') => setToast({ visible: true, message: msg, type });

  const fetchInventory = useCallback(async (isRefresh = false) => {
    if (!user || !activeBusinessId) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const docs = await getDocuments('inventory', [
        { field: 'business_id', operator: '==', value: activeBusinessId },
      ]);
      setItems([...docs].sort((a, b) => (a.item_name || '').localeCompare(b.item_name || '')));
    } finally {
      if (isRefresh) setRefreshing(false);
      else setLoading(false);
    }
  }, [user, activeBusinessId]);

  useFocusEffect(
    useCallback(() => {
      fetchInventory();
    }, [fetchInventory])
  );

  const resetForm = () => {
    setForm({
      item_name: '',
      category: CATEGORIES[0],
      unit: 'pcs',
      cost_price: '',
      selling_price: '',
      current_stock: '',
      low_stock_threshold: '5',
      barcode: '',
    });
    setEditing(null);
  };

  const openAdd = () => {
    resetForm();
    setModalVisible(true);
  };

  const openEdit = (item) => {
    setEditing(item);
    setForm({
      item_name: item.item_name || '',
      category: item.category || CATEGORIES[0],
      unit: item.unit || 'pcs',
      cost_price: item.cost_price?.toString() ?? '',
      selling_price: item.selling_price?.toString() ?? '',
      current_stock: item.current_stock?.toString() ?? '',
      low_stock_threshold: item.low_stock_threshold?.toString() ?? '5',
      barcode: item.barcode || '',
    });
    setModalVisible(true);
  };

  const openRestock = (item) => {
    setRestockTarget(item);
    setRestockQty('10');
    setRestockCost(String(Number(item.cost_price) || 0));
    setRestockMethod('Cash');
    setAutoRecordExpense(true);
  };

  const handleRestockConfirm = async () => {
    if (!restockTarget || restocking) return;
    const qty = parseInt(restockQty, 10);
    const unitCost = parseFloat(restockCost);
    if (Number.isNaN(qty) || qty <= 0) {
      showToast('Enter a positive restock quantity', 'error');
      return;
    }
    if (Number.isNaN(unitCost) || unitCost < 0) {
      showToast('Enter a valid unit cost', 'error');
      return;
    }

    setRestocking(true);
    const nowIso = new Date().toISOString();
    const newStock = (Number(restockTarget.current_stock) || 0) + qty;
    const totalExpense = Math.round(qty * unitCost * 100) / 100;

    try {
      const batch = writeBatch(db);
      const invRef = doc(db, 'inventory', restockTarget.id);
      batch.update(invRef, {
        current_stock: newStock,
        cost_price: unitCost,
        updated_at: nowIso,
      });

      if (autoRecordExpense && totalExpense > 0) {
        const txRef = doc(collection(db, 'transactions'));
        batch.set(txRef, {
          business_id: activeBusinessId,
          type: 'expense',
          amount: totalExpense,
          category_id: 'Supplies',
          payment_method: restockMethod,
          restock_item_id: restockTarget.id,
          description: `Restock: ${restockTarget.item_name} (+${qty} ${restockTarget.unit || 'pcs'})`,
          date: getLocalDateString(),
          time: getLocalTimeString(),
          items: [],
          created_at: nowIso,
        });
      }

      await batch.commit();
      bumpInventoryVersion?.();
      setRestockTarget(null);
      showToast(
        autoRecordExpense && totalExpense > 0
          ? `Added +${qty} stock & logged ${formatCurrency(totalExpense)} expense`
          : `Restocked +${qty} ${restockTarget.item_name}`,
        'success'
      );
      fetchInventory();
    } catch (e) {
      console.error('Restock error:', e);
      showToast('Restock failed', 'error');
    } finally {
      setRestocking(false);
    }
  };

  const handleSave = async () => {
    const cp = parseFloat(form.cost_price);
    const sp = parseFloat(form.selling_price);
    const st = parseInt(form.current_stock, 10);
    const threshold = Math.max(0, parseInt(form.low_stock_threshold, 10) || 0);

    if (
      !form.item_name.trim() ||
      Number.isNaN(cp) ||
      Number.isNaN(sp) ||
      Number.isNaN(st) ||
      cp < 0 ||
      sp < 0 ||
      st < 0
    ) {
      showToast('Enter valid non-negative prices and stock', 'error');
      return;
    }

    let barcode = form.barcode.trim();
    if (!barcode) {
      barcode = `BAR-${Date.now()}`;
    }

    const nowIso = new Date().toISOString();
    const data = {
      business_id: activeBusinessId,
      item_name: form.item_name.trim(),
      category: form.category,
      unit: form.unit.trim() || 'pcs',
      cost_price: cp,
      selling_price: sp,
      current_stock: st,
      low_stock_threshold: threshold,
      barcode,
      created_at: editing?.created_at || nowIso,
      ...(editing ? { updated_at: nowIso } : {}),
    };

    try {
      if (editing) {
        await updateDocument('inventory', editing.id, data);
        showToast('Item updated', 'success');
      } else {
        await addDocument('inventory', data);
        showToast('Item added', 'success');
      }
      bumpInventoryVersion?.();
      setModalVisible(false);
      fetchInventory();
    } catch {
      showToast('Save failed', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteDocument('inventory', deleteTarget.id);
      bumpInventoryVersion?.();
      setDeleteTarget(null);
      showToast('Item deleted', 'success');
      fetchInventory();
    } catch {
      showToast('Failed to delete item', 'error');
    }
  };

  const getStatus = (item) => {
    if (item.current_stock <= 0) {
      return { label: 'Out', color: t.colors.danger, bg: t.colors.dangerLight };
    }
    if (item.current_stock <= item.low_stock_threshold) {
      return { label: 'Low', color: t.colors.warning, bg: t.colors.warningLight };
    }
    return { label: 'In Stock', color: t.colors.success, bg: t.colors.successLight };
  };

  if (loading && items.length === 0) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={t.colors.primary} />
      </View>
    );
  }

  const previewRestockTotal =
    (Math.max(0, parseInt(restockQty, 10) || 0)) *
    (Math.max(0, parseFloat(restockCost) || 0));

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.background} />
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchInventory(true)} />
        }
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.headerRow}>
            <View style={styles.summaryRow}>
              <View style={[styles.summaryChip, { backgroundColor: t.colors.primaryLight }]}>
                <Text style={[styles.summaryText, { color: t.colors.primary }]}>
                  {items.length} Items
                </Text>
              </View>
              <View style={[styles.summaryChip, { backgroundColor: t.colors.warningLight }]}>
                <Text style={[styles.summaryText, { color: t.colors.warning }]}>
                  {items.filter((i) => i.current_stock <= i.low_stock_threshold).length} Low
                </Text>
              </View>
            </View>
            <TouchableOpacity style={styles.addBtn} onPress={openAdd} activeOpacity={0.7}>
              <Ionicons name="add" size={18} color={t.colors.white} />
              <Text style={styles.addText}>Add</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => {
          const status = getStatus(item);
          const unitMargin = (Number(item.selling_price) || 0) - (Number(item.cost_price) || 0);
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => openEdit(item)}
              onLongPress={() => setDeleteTarget(item)}
              activeOpacity={0.85}
            >
              <View style={styles.cardTopRow}>
                <View style={styles.cardLeft}>
                  <View style={[styles.statusDot, { backgroundColor: status.color }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {item.item_name}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {item.category} • Sell {formatCurrency(item.selling_price)} • Margin{' '}
                      {formatCurrency(unitMargin)}/{item.unit || 'pcs'}
                    </Text>
                  </View>
                </View>
                <View style={styles.cardRight}>
                  <Text style={styles.stockText}>{item.current_stock}</Text>
                  <Text style={[styles.stockLabel, { color: status.color }]}>{status.label}</Text>
                </View>
              </View>
              <View style={styles.cardActionBar}>
                <TouchableOpacity
                  style={styles.restockChipBtn}
                  onPress={() => openRestock(item)}
                >
                  <Ionicons name="add-circle-outline" size={15} color={t.colors.primary} />
                  <Text style={styles.restockChipText}>Restock</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setDeleteTarget(item)}
                  style={styles.deleteBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="trash-outline" size={16} color={t.colors.medium} />
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="cube-outline" size={48} color={t.colors.medium} />
            <Text style={styles.emptyText}>No stock items</Text>
            <Text style={styles.emptySub}>Add your first item</Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={openAdd}>
              <Text style={styles.emptyBtnText}>Add First Item</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* Add / Edit Item Modal */}
      <Modal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        title={editing ? 'Edit Item' : 'New Item'}
      >
        <ScrollView style={styles.modalContent} showsVerticalScrollIndicator={false}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Item Name *</Text>
            <TextInput
              style={styles.input}
              value={form.item_name}
              onChangeText={(x) => setForm({ ...form, item_name: x })}
              placeholder="Product name"
              placeholderTextColor={t.colors.medium}
            />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipRow}>
                {CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.chip, form.category === c && styles.chipActive]}
                    onPress={() => setForm({ ...form, category: c })}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.chipText, form.category === c && styles.chipTextActive]}>
                      {c}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
          <View style={styles.row}>
            <View style={[styles.inputGroup, { flex: 1 }]}>
              <Text style={styles.label}>Cost *</Text>
              <TextInput
                style={styles.input}
                keyboardType="decimal-pad"
                value={form.cost_price}
                onChangeText={(x) => setForm({ ...form, cost_price: x })}
                placeholder="0"
                placeholderTextColor={t.colors.medium}
              />
            </View>
            <View style={[styles.inputGroup, { flex: 1 }]}>
              <Text style={styles.label}>Selling *</Text>
              <TextInput
                style={styles.input}
                keyboardType="decimal-pad"
                value={form.selling_price}
                onChangeText={(x) => setForm({ ...form, selling_price: x })}
                placeholder="0"
                placeholderTextColor={t.colors.medium}
              />
            </View>
          </View>
          <View style={styles.row}>
            <View style={[styles.inputGroup, { flex: 1 }]}>
              <Text style={styles.label}>Stock *</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={form.current_stock}
                onChangeText={(x) => setForm({ ...form, current_stock: x })}
                placeholder="0"
                placeholderTextColor={t.colors.medium}
              />
            </View>
            <View style={[styles.inputGroup, { flex: 1 }]}>
              <Text style={styles.label}>Unit</Text>
              <TextInput
                style={styles.input}
                value={form.unit}
                onChangeText={(x) => setForm({ ...form, unit: x })}
                placeholder="pcs"
                placeholderTextColor={t.colors.medium}
              />
            </View>
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Low Stock Alert</Text>
            <TextInput
              style={styles.input}
              keyboardType="number-pad"
              value={form.low_stock_threshold}
              onChangeText={(x) => setForm({ ...form, low_stock_threshold: x })}
              placeholder="5"
              placeholderTextColor={t.colors.medium}
            />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Barcode</Text>
            <View style={styles.barcodeFieldRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={form.barcode}
                onChangeText={(x) => setForm({ ...form, barcode: x })}
                placeholder="Scan or auto-generate"
                placeholderTextColor={t.colors.medium}
              />
              <TouchableOpacity
                style={styles.scanBarcodeBtn}
                onPress={() => setScannerVisible(true)}
              >
                <Ionicons name="scan-outline" size={20} color={t.colors.white} />
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity style={styles.saveBtn} onPress={handleSave} activeOpacity={0.8}>
            <Text style={styles.saveText}>{editing ? 'Update Item' : 'Add Item'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </Modal>

      {/* One-Tap Restock Modal */}
      <Modal
        visible={!!restockTarget}
        onClose={() => setRestockTarget(null)}
        title={`Restock ${restockTarget?.item_name || ''}`}
      >
        {restockTarget && (
          <View>
            <Text style={styles.restockCurrent}>
              Current Stock: {restockTarget.current_stock} {restockTarget.unit || 'pcs'}
            </Text>
            <View style={styles.quickQtyRow}>
              {QUICK_RESTOCK_QTYS.map((q) => (
                <TouchableOpacity
                  key={q}
                  style={[
                    styles.quickQtyChip,
                    restockQty === String(q) && styles.quickQtyChipActive,
                  ]}
                  onPress={() => setRestockQty(String(q))}
                >
                  <Text
                    style={[
                      styles.quickQtyText,
                      restockQty === String(q) && styles.quickQtyTextActive,
                    ]}
                  >
                    +{q}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.row}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.label}>Add Qty *</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  value={restockQty}
                  onChangeText={setRestockQty}
                />
              </View>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.label}>Unit Cost *</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  value={restockCost}
                  onChangeText={setRestockCost}
                />
              </View>
            </View>

            <View style={styles.expenseSwitchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>Auto-record Supplies Expense</Text>
                <Text style={styles.switchSub}>
                  Total: {formatCurrency(previewRestockTotal)}
                </Text>
              </View>
              <Switch
                value={autoRecordExpense}
                onValueChange={setAutoRecordExpense}
                trackColor={{ false: t.colors.border, true: t.colors.primary }}
                thumbColor={t.colors.white}
              />
            </View>

            {autoRecordExpense && (
              <View style={styles.methodRow}>
                {PAYMENT_METHODS.map((pm) => (
                  <TouchableOpacity
                    key={pm}
                    style={[styles.pmChip, restockMethod === pm && styles.pmChipActive]}
                    onPress={() => setRestockMethod(pm)}
                  >
                    <Text
                      style={[
                        styles.pmChipText,
                        restockMethod === pm && styles.pmChipTextActive,
                      ]}
                    >
                      {pm}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <TouchableOpacity
              style={styles.saveBtn}
              onPress={handleRestockConfirm}
              disabled={restocking}
            >
              {restocking ? (
                <ActivityIndicator color={t.colors.white} />
              ) : (
                <Text style={styles.saveText}>Confirm Restock</Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </Modal>

      <CameraBarcodeModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onScanned={(code) => setForm((prev) => ({ ...prev, barcode: code }))}
      />

      <ConfirmDeleteModal
        visible={!!deleteTarget}
        title="Delete Stock Item"
        message={`Remove "${deleteTarget?.item_name}" from inventory?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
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
  list: { padding: t.spacing.lg, paddingBottom: 30 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: t.spacing.xl },
  summaryRow: { flexDirection: 'row', gap: t.spacing.sm },
  summaryChip: { paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.xs, borderRadius: t.radius.pill },
  summaryText: { fontSize: 12, fontFamily: t.typography.bodySemiBold, fontWeight: '600' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: t.colors.primary, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm, borderRadius: t.radius.button },
  addText: { color: t.colors.white, fontSize: 14, fontFamily: t.typography.bodySemiBold },
  card: { backgroundColor: t.colors.surface, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, marginBottom: t.spacing.md, ...t.shadows.sm },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardLeft: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, flex: 1, marginRight: 8 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  itemName: { fontSize: 15, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.dark },
  itemMeta: { fontSize: 12, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 2 },
  cardRight: { alignItems: 'flex-end' },
  stockText: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  stockLabel: { fontSize: 11, fontFamily: t.typography.bodyBold, textTransform: 'uppercase', marginTop: 2 },
  cardActionBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: t.colors.border },
  restockChipBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.colors.primaryLight, paddingHorizontal: 12, paddingVertical: 6, borderRadius: t.radius.pill },
  restockChipText: { fontSize: 12, fontFamily: t.typography.bodySemiBold, color: t.colors.primary },
  deleteBtn: { padding: 4 },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyText: { fontSize: 16, fontFamily: t.typography.bodySemiBold, color: t.colors.dark, marginTop: t.spacing.lg },
  emptySub: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium, marginTop: t.spacing.xs },
  emptyBtn: { backgroundColor: t.colors.primary, paddingHorizontal: t.spacing.xl, paddingVertical: t.spacing.md, borderRadius: t.radius.button, marginTop: t.spacing.lg },
  emptyBtnText: { color: t.colors.white, fontSize: 14, fontFamily: t.typography.bodySemiBold },
  modalContent: { marginTop: t.spacing.sm, maxHeight: 500 },
  inputGroup: { marginBottom: t.spacing.md },
  label: { fontSize: 12, fontFamily: t.typography.bodyBold, fontWeight: '700', color: t.colors.medium, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: t.spacing.sm },
  input: { backgroundColor: t.colors.background, borderRadius: t.radius.input, borderWidth: 1.5, borderColor: t.colors.border, paddingHorizontal: t.spacing.md, paddingVertical: 0, textAlignVertical: 'center', fontSize: 15, fontFamily: t.typography.body, color: t.colors.dark, height: 48 },
  barcodeFieldRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  scanBarcodeBtn: { width: 48, height: 48, borderRadius: t.radius.input, backgroundColor: t.colors.secondary, justifyContent: 'center', alignItems: 'center' },
  chipRow: { flexDirection: 'row', gap: t.spacing.sm },
  chip: { paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderRadius: t.radius.pill, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border },
  chipActive: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  chipText: { fontSize: 12, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  chipTextActive: { color: t.colors.white },
  row: { flexDirection: 'row', gap: t.spacing.md },
  saveBtn: { backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: 14, alignItems: 'center', marginTop: t.spacing.sm },
  saveText: { color: t.colors.white, fontSize: 16, fontFamily: t.typography.bodySemiBold },
  restockCurrent: { fontSize: 13, fontFamily: t.typography.bodyMedium, color: t.colors.medium, marginBottom: 10 },
  quickQtyRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  quickQtyChip: { flex: 1, paddingVertical: 7, borderRadius: t.radius.pill, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border, alignItems: 'center' },
  quickQtyChipActive: { backgroundColor: t.colors.primaryLight, borderColor: t.colors.primary },
  quickQtyText: { fontSize: 13, fontFamily: t.typography.bodySemiBold, color: t.colors.medium },
  quickQtyTextActive: { color: t.colors.primary },
  expenseSwitchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  switchTitle: { fontSize: 14, fontFamily: t.typography.bodySemiBold, color: t.colors.dark },
  switchSub: { fontSize: 12, fontFamily: t.typography.body, color: t.colors.primary, marginTop: 2 },
  methodRow: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  pmChip: { flex: 1, paddingVertical: 7, borderRadius: t.radius.button, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border, alignItems: 'center' },
  pmChipActive: { backgroundColor: t.colors.dark, borderColor: t.colors.dark },
  pmChipText: { fontSize: 12, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  pmChipTextActive: { color: t.colors.white, fontFamily: t.typography.bodySemiBold },
});

export default InventoryScreen;
