import React from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { t } from '../styles/designSystem';
import { useFormat } from '../utils/format';
import { getSaleCollectionBreakdown } from '../utils/analyticsUtils';
import { escapeHtml, exportOrPrintHtml } from '../utils/exportUtils';

const ReceiptModal = ({ visible, onClose, receiptData, businessInfo }) => {
  const { activeBusiness } = useAuth();
  const { formatCurrency, formatDate } = useFormat();

  if (!receiptData) return null;

  const biz = businessInfo || activeBusiness;
  const items = Array.isArray(receiptData.items) ? receiptData.items : [];
  const saleBreakdown =
    receiptData.type === 'sale' ? getSaleCollectionBreakdown(receiptData) : null;

  const handlePrint = async () => {
    const storeName = escapeHtml(biz?.business_name || 'KITA-LOG');
    const addressHtml = biz?.address ? `<div>${escapeHtml(biz.address)}</div>` : '';
    const phoneHtml = biz?.phone ? `<div>Tel: ${escapeHtml(biz.phone)}</div>` : '';
    const dateTimeHtml = `${escapeHtml(formatDate(receiptData.date))} ${escapeHtml(receiptData.time || '')}`;
    const methodHtml = `<div>Payment: ${escapeHtml(receiptData.payment_method || 'Cash')}</div>`;
    const customerHtml = receiptData.customer_name
      ? `<div>Customer: ${escapeHtml(receiptData.customer_name)}</div>`
      : '';
    const descHtml = receiptData.description
      ? `<div class="desc">${escapeHtml(receiptData.description)}</div>`
      : '';

    const itemsRowsHtml = items
      .map(
        (item) => `
          <div class="item-row">
            <span>${escapeHtml(item.name)} x${escapeHtml(item.quantity)}</span>
            <span>${escapeHtml(formatCurrency((Number(item.price) || 0) * (Number(item.quantity) || 0)))}</span>
          </div>`
      )
      .join('');

    const utangFooterHtml =
      saleBreakdown && saleBreakdown.balanceDue > 0
        ? `
          <div class="item-row"><span>Paid:</span><span>${escapeHtml(formatCurrency(saleBreakdown.collected))}</span></div>
          <div class="item-row" style="color:#BC4800;font-weight:bold;">
            <span>Balance Due (Utang):</span><span>${escapeHtml(formatCurrency(saleBreakdown.balanceDue))}</span>
          </div>
          ${receiptData.due_date ? `<div style="text-align:right;font-size:12px;">Due: ${escapeHtml(formatDate(receiptData.due_date))}</div>` : ''}
        `
        : '';

    const html = `
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            body { font-family: 'Courier New', monospace; padding: 20px; color: #0F172A; }
            .header { text-align: center; margin-bottom: 16px; }
            .store-name { font-size: 20px; font-weight: bold; }
            .desc { margin: 10px 0; font-size: 13px; }
            .items { margin: 16px 0; border-top: 1px dashed #333; padding-top: 8px; }
            .item-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 13px; }
            .total { border-top: 1px solid #000; margin-top: 10px; padding-top: 8px; font-size: 16px; text-align: right; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="store-name">${storeName}</div>
            ${addressHtml}
            ${phoneHtml}
            <div>${dateTimeHtml}</div>
            ${methodHtml}
            ${customerHtml}
          </div>
          ${descHtml}
          ${itemsRowsHtml ? `<div class="items">${itemsRowsHtml}</div>` : ''}
          <div class="total">
            <strong>Total: ${escapeHtml(formatCurrency(receiptData.amount))}</strong>
            ${utangFooterHtml}
          </div>
        </body>
      </html>
    `;

    try {
      await exportOrPrintHtml(html, 'Print Receipt');
    } catch (e) {
      console.error('Print error:', e);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Ionicons
              name={
                saleBreakdown && saleBreakdown.balanceDue > 0
                  ? 'document-text'
                  : 'checkmark-circle'
              }
              size={40}
              color={
                saleBreakdown && saleBreakdown.balanceDue > 0
                  ? t.colors.secondary
                  : t.colors.success
              }
            />
            <Text style={styles.title}>{biz?.business_name || 'Transaction Receipt'}</Text>
          </View>
          <ScrollView style={styles.details}>
            <Text style={styles.label}>
              Date: {formatDate(receiptData.date)} {receiptData.time}
            </Text>
            <Text style={styles.label}>
              Type: {receiptData.type === 'sale' ? 'Income' : 'Expense'} (
              {receiptData.payment_method || 'Cash'})
            </Text>
            {receiptData.customer_name ? (
              <Text style={styles.label}>Customer: {receiptData.customer_name}</Text>
            ) : null}
            {receiptData.category_id ? (
              <Text style={styles.label}>Category: {receiptData.category_id}</Text>
            ) : null}
            <Text style={styles.label}>Total Amount: {formatCurrency(receiptData.amount)}</Text>
            {saleBreakdown && saleBreakdown.balanceDue > 0 ? (
              <View style={styles.utangSummary}>
                <Text style={styles.utangLine}>
                  Paid Now: {formatCurrency(saleBreakdown.collected)}
                </Text>
                <Text style={styles.utangDueLine}>
                  Balance Due (Utang): {formatCurrency(saleBreakdown.balanceDue)}
                </Text>
                {receiptData.due_date ? (
                  <Text style={styles.utangLine}>
                    Due Date: {formatDate(receiptData.due_date)}
                  </Text>
                ) : null}
              </View>
            ) : null}
            {receiptData.description ? (
              <Text style={styles.label}>Description: {receiptData.description}</Text>
            ) : null}
            {items.length > 0 && (
              <View style={styles.itemsTable}>
                <Text style={styles.sectionTitle}>Items</Text>
                {items.map((item, index) => (
                  <View key={`${item.item_id || index}`} style={styles.itemRow}>
                    <Text style={styles.itemName}>
                      {item.name} x{item.quantity}
                    </Text>
                    <Text style={styles.itemTotal}>
                      {formatCurrency((Number(item.price) || 0) * (Number(item.quantity) || 0))}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.printBtn} onPress={handlePrint}>
              <Ionicons name="print-outline" size={20} color={t.colors.white} />
              <Text style={styles.printText}>Print / Share</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: t.colors.overlay },
  card: { width: '85%', maxHeight: '80%', backgroundColor: t.colors.surface, borderRadius: 20, padding: 20, ...t.shadows.xl },
  header: { alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginTop: 8, textAlign: 'center' },
  details: { marginBottom: 16 },
  label: { fontSize: 14, fontFamily: t.typography.body, color: t.colors.dark, marginBottom: 6 },
  utangSummary: { backgroundColor: t.colors.secondaryLight, borderRadius: 10, padding: 10, marginVertical: 6 },
  utangLine: { fontSize: 13, fontFamily: t.typography.bodyMedium, color: t.colors.dark, marginBottom: 2 },
  utangDueLine: { fontSize: 14, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.secondary, marginBottom: 2 },
  sectionTitle: { fontSize: 16, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginTop: 12, marginBottom: 8 },
  itemsTable: {},
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  itemName: { fontSize: 14, fontFamily: t.typography.bodyMedium, color: t.colors.dark, flex: 1 },
  itemTotal: { fontSize: 14, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.primary },
  buttonRow: { flexDirection: 'row', gap: 12 },
  printBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: 14 },
  printText: { color: t.colors.white, fontSize: 16, fontFamily: t.typography.bodySemiBold, fontWeight: '600' },
  closeBtn: { flex: 1, backgroundColor: t.colors.background, borderRadius: t.radius.button, paddingVertical: 14, alignItems: 'center' },
  closeText: { fontSize: 16, fontFamily: t.typography.bodySemiBold, color: t.colors.medium },
});

export default ReceiptModal;
