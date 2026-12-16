import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, StatusBar, ActivityIndicator, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { File } from 'expo-file-system';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../context/AuthContext';
import { getDocuments } from '../services/firestoreService';
import { t } from '../styles/designSystem';
import Toast from '../components/Toast';
import FadeInView from '../components/FadeInView';
import { getLocalDateString } from '../utils/dateUtils';
import { exportTextFile } from '../utils/exportUtils';

async function pickJsonTextCrossPlatform() {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.onchange = async (event) => {
        const selected = event.target.files?.[0];
        if (!selected) {
          resolve(null);
          return;
        }
        try {
          const text = await selected.text();
          resolve(text);
        } catch (err) {
          reject(err);
        }
      };
      input.click();
    });
  }

  const picked = await File.pickFileAsync(undefined, 'application/json');
  if (!picked) return null;
  const selectedFile = Array.isArray(picked) ? picked[0] : picked;
  return selectedFile.text();
}

const BackupScreen = ({ onClose }) => {
  const { activeBusiness, activeBusinessId, bumpInventoryVersion } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '', type: 'success' });

  const showToast = (msg, type = 'success') => setToast({ visible: true, message: msg, type });

  const handleExport = async () => {
    if (!activeBusinessId) {
      showToast('Select or add a business first', 'error');
      return;
    }
    setExporting(true);
    try {
      const bizFilter = [{ field: 'business_id', operator: '==', value: activeBusinessId }];
      const [transactions, inventory, budgets, recurringTransactions] = await Promise.all([
        getDocuments('transactions', bizFilter),
        getDocuments('inventory', bizFilter),
        getDocuments('budgets', bizFilter),
        getDocuments('recurring_transactions', bizFilter),
      ]);

      const backup = {
        version: '2.1',
        exported_at: new Date().toISOString(),
        business: {
          id: activeBusinessId,
          business_name: activeBusiness?.business_name || '',
          business_type: activeBusiness?.business_type || '',
        },
        data: {
          transactions,
          inventory,
          budgets,
          recurring_transactions: recurringTransactions,
        },
      };

      const json = JSON.stringify(backup, null, 2);
      const filename = `kitalog_backup_${getLocalDateString()}.json`;
      await exportTextFile({
        filename,
        content: json,
        mimeType: 'application/json',
        dialogTitle: 'Save KITA-LOG Backup',
      });
      showToast(
        `Exported ${transactions.length} transactions & ${inventory.length} items`,
        'success'
      );
    } catch (e) {
      console.error('Backup export error:', e);
      showToast('Export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleRestore = async () => {
    if (!activeBusinessId) {
      showToast('Select or add a business first', 'error');
      return;
    }
    setRestoring(true);
    try {
      const rawText = await pickJsonTextCrossPlatform();
      if (!rawText) {
        setRestoring(false);
        return;
      }

      const parsed = JSON.parse(rawText);
      const data = parsed?.data;
      if (!data || typeof data !== 'object') {
        throw new Error('Invalid backup format');
      }

      const nowIso = new Date().toISOString();
      const operations = [];

      (Array.isArray(data.inventory) ? data.inventory : []).forEach((item) => {
        if (!item?.item_name) return;
        operations.push({
          col: 'inventory',
          doc: {
            business_id: activeBusinessId,
            item_name: String(item.item_name).slice(0, 200),
            category: String(item.category || 'Others').slice(0, 100),
            unit: String(item.unit || 'pcs').slice(0, 50),
            cost_price: Math.max(0, Number(item.cost_price) || 0),
            selling_price: Math.max(0, Number(item.selling_price) || 0),
            current_stock: Math.max(0, Number(item.current_stock) || 0),
            low_stock_threshold: Math.max(0, Number(item.low_stock_threshold) || 5),
            barcode: String(item.barcode || '').slice(0, 100),
            created_at: String(item.created_at || nowIso).slice(0, 40),
          },
        });
      });

      (Array.isArray(data.transactions) ? data.transactions : []).forEach((tx) => {
        if (!tx?.type || !tx?.date) return;
        operations.push({
          col: 'transactions',
          doc: {
            business_id: activeBusinessId,
            type: tx.type === 'sale' ? 'sale' : 'expense',
            amount: Math.max(0, Number(tx.amount) || 0),
            description: String(tx.description || '').slice(0, 500),
            ...(tx.category_id ? { category_id: String(tx.category_id).slice(0, 100) } : {}),
            ...(tx.payment_method ? { payment_method: String(tx.payment_method).slice(0, 30) } : {}),
            ...(tx.payment_status && ['paid', 'unpaid', 'partial'].includes(tx.payment_status)
              ? { payment_status: tx.payment_status }
              : {}),
            ...(typeof tx.is_utang === 'boolean' ? { is_utang: tx.is_utang } : {}),
            ...(tx.amount_paid !== undefined ? { amount_paid: Math.max(0, Number(tx.amount_paid) || 0) } : {}),
            ...(tx.balance_due !== undefined ? { balance_due: Math.max(0, Number(tx.balance_due) || 0) } : {}),
            ...(tx.customer_name ? { customer_name: String(tx.customer_name).slice(0, 120) } : {}),
            ...(tx.customer_phone ? { customer_phone: String(tx.customer_phone).slice(0, 40) } : {}),
            ...(tx.due_date ? { due_date: String(tx.due_date).slice(0, 20) } : {}),
            ...(Array.isArray(tx.payment_history) ? { payment_history: tx.payment_history.slice(0, 100) } : {}),
            ...(tx.total_cost !== undefined ? { total_cost: Math.max(0, Number(tx.total_cost) || 0) } : {}),
            date: String(tx.date).slice(0, 20),
            time: String(tx.time || '00:00').slice(0, 20),
            items: Array.isArray(tx.items) ? tx.items.slice(0, 100) : [],
            created_at: String(tx.created_at || nowIso).slice(0, 40),
          },
        });
      });

      (Array.isArray(data.budgets) ? data.budgets : []).forEach((b) => {
        const amt = Number(b?.amount) || 0;
        if (!b?.category_id || !b?.month || amt <= 0) return;
        operations.push({
          col: 'budgets',
          doc: {
            business_id: activeBusinessId,
            category_id: String(b.category_id).slice(0, 100),
            month: String(b.month).slice(0, 10),
            amount: amt,
            created_at: String(b.created_at || nowIso).slice(0, 40),
          },
        });
      });

      (Array.isArray(data.recurring_transactions) ? data.recurring_transactions : []).forEach((r) => {
        const amt = Number(r?.amount) || 0;
        if (!r?.name || !r?.next_due || amt <= 0) return;
        operations.push({
          col: 'recurring_transactions',
          doc: {
            business_id: activeBusinessId,
            name: String(r.name).slice(0, 200),
            amount: amt,
            frequency: ['daily', 'weekly', 'monthly', 'yearly'].includes(r.frequency)
              ? r.frequency
              : 'monthly',
            day_of_month: Math.max(1, Math.min(31, Number(r.day_of_month) || 1)),
            type: r.type === 'sale' ? 'sale' : 'expense',
            next_due: String(r.next_due).slice(0, 20),
            created_at: String(r.created_at || nowIso).slice(0, 40),
          },
        });
      });

      for (let i = 0; i < operations.length; i += 450) {
        const batch = writeBatch(db);
        operations.slice(i, i + 450).forEach((op) => {
          const ref = doc(collection(db, op.col));
          batch.set(ref, op.doc);
        });
        await batch.commit();
      }

      bumpInventoryVersion?.();
      showToast(`Restored ${operations.length} records into ${activeBusiness?.business_name || 'business'}`, 'success');
    } catch (e) {
      console.error('Restore error:', e);
      showToast(e?.message || 'Restore failed', 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <FadeInView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.surface} />
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={t.colors.dark} />
        </TouchableOpacity>
        <Text style={styles.title}>Backup & Restore</Text>
        <View style={{ width: 44 }} />
      </View>
      <View style={styles.content}>
        <View style={styles.iconCircle}>
          <Ionicons name="cloud-upload-outline" size={48} color={t.colors.primary} />
        </View>
        <Text style={styles.heading}>
          {activeBusiness?.business_name || 'Business'} Backup
        </Text>
        <Text style={styles.desc}>
          Export all transactions, inventory, budgets, and recurring schedules for the active
          business as a JSON file, or restore records from a previous backup.
        </Text>
        <TouchableOpacity
          style={styles.btn}
          onPress={handleExport}
          disabled={exporting || restoring}
        >
          {exporting ? (
            <ActivityIndicator color={t.colors.white} />
          ) : (
            <>
              <Ionicons name="download-outline" size={20} color={t.colors.white} />
              <Text style={styles.btnText}>Export JSON Backup</Text>
            </>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.restoreBtn}
          onPress={handleRestore}
          disabled={exporting || restoring}
        >
          {restoring ? (
            <ActivityIndicator color={t.colors.primary} />
          ) : (
            <>
              <Ionicons name="cloud-upload-outline" size={20} color={t.colors.primary} />
              <Text style={styles.restoreBtnText}>Restore From JSON File</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
      <Toast
        message={toast.message}
        visible={toast.visible}
        type={toast.type}
        onHide={() => setToast({ ...toast, visible: false })}
      />
    </FadeInView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: t.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.colors.surface, paddingTop: 52, paddingBottom: t.spacing.md, paddingHorizontal: t.spacing.lg, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-start' },
  title: { fontSize: 18, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  content: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: t.spacing.xxl },
  iconCircle: { width: 100, height: 100, borderRadius: 50, backgroundColor: t.colors.primaryLight, justifyContent: 'center', alignItems: 'center', marginBottom: t.spacing.xxl },
  heading: { fontSize: 22, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginBottom: t.spacing.md, textAlign: 'center' },
  desc: { fontSize: 14, fontFamily: t.typography.body, color: t.colors.medium, textAlign: 'center', lineHeight: 22, marginBottom: t.spacing.xxxl, paddingHorizontal: t.spacing.lg },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: t.spacing.lg, paddingHorizontal: t.spacing.xxxl, marginBottom: t.spacing.md },
  btnText: { color: t.colors.white, fontSize: 16, fontFamily: t.typography.bodySemiBold },
  restoreBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', backgroundColor: t.colors.surface, borderWidth: 1.5, borderColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: t.spacing.lg, paddingHorizontal: t.spacing.xxxl },
  restoreBtnText: { color: t.colors.primary, fontSize: 16, fontFamily: t.typography.bodySemiBold },
});

export default BackupScreen;
