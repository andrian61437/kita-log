import React from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../styles/designSystem';
import { PRO_MONTHLY_PRICE_PHP } from '../utils/subscriptionUtils';

const UpgradeConfirmModal = ({ visible, onCancel, onConfirm, reason }) => (
  <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
    <View style={styles.overlay}>
      <View style={styles.card}>
        <View style={styles.iconBadge}>
          <Ionicons name="rocket-outline" size={28} color={t.colors.secondary} />
        </View>
        <Text style={styles.kicker}>PRO PLAN</Text>
        <Text style={styles.title}>Upgrade to KITA-LOG Pro</Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>₱{PRO_MONTHLY_PRICE_PHP}</Text>
          <Text style={styles.perMonth}> / month</Text>
        </View>
        <Text style={styles.message}>
          {reason ||
            'Unlock unlimited shops, unlimited KITA-LOG AI chat & receipt scanning, and live cloud sync. Pay easily with GCash or Maya.'}
        </Text>
        <View style={styles.buttonRow}>
          <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
            <Text style={styles.cancelText}>Not Now</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.confirmBtn} onPress={onConfirm}>
            <Text style={styles.confirmText}>Continue</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  </Modal>
);

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: t.colors.overlay, padding: 16 },
  card: { width: '100%', maxWidth: 400, backgroundColor: t.colors.surface, borderRadius: 22, padding: 24, alignItems: 'center', ...t.shadows.xl },
  iconBadge: { width: 56, height: 56, borderRadius: 18, backgroundColor: t.colors.secondaryLight, justifyContent: 'center', alignItems: 'center' },
  kicker: { fontSize: 11, fontFamily: t.typography.bodyBold, fontWeight: '700', color: t.colors.secondary, letterSpacing: 1, marginTop: 12 },
  title: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginTop: 4, textAlign: 'center' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
  price: { fontSize: 30, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.primary },
  perMonth: { fontSize: 14, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  message: { fontSize: 14, fontFamily: t.typography.body, color: t.colors.medium, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  buttonRow: { flexDirection: 'row', gap: 12, marginTop: 22, width: '100%' },
  cancelBtn: { flex: 1, backgroundColor: t.colors.background, borderRadius: t.radius.button, paddingVertical: 13, alignItems: 'center' },
  cancelText: { color: t.colors.medium, fontSize: 15, fontFamily: t.typography.bodySemiBold },
  confirmBtn: { flex: 1, backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: 13, alignItems: 'center' },
  confirmText: { color: t.colors.white, fontSize: 15, fontFamily: t.typography.bodySemiBold, fontWeight: '600' },
});

export default UpgradeConfirmModal;
