import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { t } from '../styles/designSystem';
import {
  PRO_MONTHLY_PRICE_PHP,
  formatPlanDate,
  isValidPhMobile,
  normalizePhMobile,
} from '../utils/subscriptionUtils';

const WALLETS = [
  { key: 'GCash', label: 'GCash', color: '#007DFE', bg: '#EBF4FF', sub: 'Instant e-wallet pay' },
  { key: 'Maya', label: 'Maya', color: '#00B14F', bg: '#ECFDF3', sub: 'Instant e-wallet pay' },
];

const PRO_PERKS = [
  'Unlimited shops under one account',
  'Unlimited KITA-LOG AI chat & receipt scanning',
  'Live cloud sync across mobile & web',
  'Cancel anytime — no lock-in',
];

const UpgradeModal = ({ visible, onClose, onUpgraded, reason }) => {
  const { unlockUnlimited } = useAuth();
  const [provider, setProvider] = useState('GCash');
  const [mobile, setMobile] = useState('');
  const [errorText, setErrorText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    if (visible) {
      setErrorText('');
      setSubmitting(false);
      setReceipt(null);
    }
  }, [visible]);

  const selectedWallet = WALLETS.find((w) => w.key === provider) || WALLETS[0];

  const handleUseDemoNumber = () => {
    setMobile('09171234567');
    setErrorText('');
  };

  const handlePay = async () => {
    if (!isValidPhMobile(mobile)) {
      setErrorText('Enter a valid 11-digit PH mobile number (e.g. 09171234567) or tap Demo Number.');
      return;
    }
    setErrorText('');
    setSubmitting(true);
    try {
      const createdReceipt = await unlockUnlimited({
        provider,
        mobile: normalizePhMobile(mobile),
      });
      setReceipt(createdReceipt);
    } catch (e) {
      setErrorText(e?.message || 'Could not complete payment right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinishReceipt = () => {
    const doneReceipt = receipt;
    setReceipt(null);
    onUpgraded?.(doneReceipt);
    onClose?.();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.card}>
          {receipt ? (
            <View style={styles.receiptContainer}>
              <View style={styles.successBadge}>
                <Ionicons name="checkmark-circle" size={44} color={t.colors.success} />
              </View>
              <Text style={styles.receiptTitle}>Pro Plan Activated!</Text>
              <Text style={styles.receiptSub}>
                Unlimited shops & full KITA-LOG AI are now unlocked on your account.
              </Text>

              <View style={styles.receiptBox}>
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Plan</Text>
                  <Text style={styles.receiptValue}>KITA-LOG Pro (Monthly)</Text>
                </View>
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Amount Paid</Text>
                  <Text style={styles.receiptValueBold}>₱{receipt.price_php}.00</Text>
                </View>
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Paid Via</Text>
                  <Text style={styles.receiptValue}>
                    {receipt.provider} ({receipt.masked_mobile})
                  </Text>
                </View>
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Reference No.</Text>
                  <Text style={styles.receiptRef}>{receipt.reference}</Text>
                </View>
                <View style={[styles.receiptRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.receiptLabel}>Next Renewal</Text>
                  <Text style={styles.receiptValue}>{formatPlanDate(receipt.renews_at)}</Text>
                </View>
              </View>

              <TouchableOpacity style={styles.primaryBtn} onPress={handleFinishReceipt}>
                <Text style={styles.primaryBtnText}>Start Using KITA-LOG Pro</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.topHeader}>
                <View style={styles.proPill}>
                  <Ionicons name="sparkles" size={13} color={t.colors.secondary} />
                  <Text style={styles.proPillText}>KITA-LOG PRO</Text>
                </View>
                <TouchableOpacity onPress={onClose} style={styles.closeIconBtn}>
                  <Ionicons name="close" size={22} color={t.colors.medium} />
                </TouchableOpacity>
              </View>

              <Text style={styles.title}>Simple, Fair & Built to Scale</Text>
              <View style={styles.priceLine}>
                <Text style={styles.price}>₱{PRO_MONTHLY_PRICE_PHP}</Text>
                <Text style={styles.priceUnit}> / month</Text>
              </View>

              {reason ? (
                <View style={styles.reasonBanner}>
                  <Ionicons name="information-circle" size={18} color={t.colors.secondary} />
                  <Text style={styles.reasonText}>{reason}</Text>
                </View>
              ) : null}

              <View style={styles.perksBox}>
                {PRO_PERKS.map((perk) => (
                  <View key={perk} style={styles.perkRow}>
                    <Ionicons name="checkmark-circle" size={17} color={t.colors.success} />
                    <Text style={styles.perkText}>{perk}</Text>
                  </View>
                ))}
              </View>

              <Text style={styles.sectionLabel}>1. Choose E-Wallet</Text>
              <View style={styles.walletRow}>
                {WALLETS.map((w) => {
                  const active = provider === w.key;
                  return (
                    <TouchableOpacity
                      key={w.key}
                      style={[
                        styles.walletCard,
                        active && { borderColor: w.color, backgroundColor: w.bg },
                      ]}
                      onPress={() => setProvider(w.key)}
                      activeOpacity={0.85}
                    >
                      <View style={styles.walletCardHeader}>
                        <View style={[styles.walletDot, { backgroundColor: w.color }]} />
                        <Text style={[styles.walletName, active && { color: w.color }]}>
                          {w.label}
                        </Text>
                        {active ? (
                          <Ionicons name="checkmark-circle" size={18} color={w.color} />
                        ) : null}
                      </View>
                      <Text style={styles.walletSub}>{w.sub}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.mobileHeaderRow}>
                <Text style={styles.sectionLabel}>2. {provider} Mobile Number</Text>
                <TouchableOpacity onPress={handleUseDemoNumber} style={styles.demoChip}>
                  <Text style={styles.demoChipText}>Use Demo Number</Text>
                </TouchableOpacity>
              </View>

              <TextInput
                style={styles.mobileInput}
                placeholder="0917 123 4567"
                placeholderTextColor={t.colors.medium}
                keyboardType="phone-pad"
                value={mobile}
                onChangeText={(val) => {
                  setMobile(val);
                  if (errorText) setErrorText('');
                }}
                maxLength={16}
              />

              {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { backgroundColor: selectedWallet.color },
                  submitting && { opacity: 0.65 },
                ]}
                onPress={handlePay}
                disabled={submitting}
              >
                <Ionicons name="shield-checkmark-outline" size={18} color={t.colors.white} />
                <Text style={styles.primaryBtnText}>
                  {submitting
                    ? 'Processing...'
                    : `Pay ₱${PRO_MONTHLY_PRICE_PHP}.00 via ${provider}`}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.cancelBtn} onPress={onClose} disabled={submitting}>
                <Text style={styles.cancelText}>Keep Free Plan (₱0)</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: t.colors.overlay, padding: 16 },
  card: { width: '100%', maxWidth: 440, maxHeight: '92%', backgroundColor: t.colors.surface, borderRadius: 24, padding: 22, ...t.shadows.xl },
  topHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  proPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.colors.secondaryLight, paddingHorizontal: 10, paddingVertical: 4, borderRadius: t.radius.pill },
  proPillText: { fontSize: 11, fontFamily: t.typography.bodyBold, fontWeight: '700', color: t.colors.secondary, letterSpacing: 0.6 },
  closeIconBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: t.colors.background, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 21, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  priceLine: { flexDirection: 'row', alignItems: 'baseline', marginTop: 4, marginBottom: 12 },
  price: { fontSize: 32, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.primary },
  priceUnit: { fontSize: 14, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  reasonBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.colors.secondaryLight, borderRadius: 12, padding: 10, marginBottom: 12, borderWidth: 1, borderColor: `${t.colors.secondary}40` },
  reasonText: { flex: 1, fontSize: 12, fontFamily: t.typography.bodyMedium, color: t.colors.dark, lineHeight: 17 },
  perksBox: { backgroundColor: t.colors.background, borderRadius: 14, padding: 12, gap: 7, marginBottom: 14 },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  perkText: { fontSize: 13, fontFamily: t.typography.bodyMedium, color: t.colors.dark, flex: 1 },
  sectionLabel: { fontSize: 11, fontFamily: t.typography.bodyBold, fontWeight: '700', color: t.colors.medium, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  walletRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  walletCard: { flex: 1, borderRadius: 14, borderWidth: 1.5, borderColor: t.colors.border, backgroundColor: t.colors.background, padding: 12 },
  walletCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  walletDot: { width: 10, height: 10, borderRadius: 5 },
  walletName: { flex: 1, fontSize: 15, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  walletSub: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 4 },
  mobileHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  demoChip: { backgroundColor: t.colors.primaryLight, paddingHorizontal: 10, paddingVertical: 4, borderRadius: t.radius.pill },
  demoChipText: { fontSize: 11, fontFamily: t.typography.bodySemiBold, color: t.colors.primary },
  mobileInput: { backgroundColor: t.colors.background, borderRadius: t.radius.input, borderWidth: 1.5, borderColor: t.colors.border, paddingHorizontal: 14, height: 46, fontSize: 15, fontFamily: t.typography.bodySemiBold, color: t.colors.dark },
  errorText: { color: t.colors.danger, fontSize: 12, fontFamily: t.typography.bodyMedium, marginTop: 8 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: 14, marginTop: 16, width: '100%', ...t.shadows.sm },
  primaryBtnText: { color: t.colors.white, fontSize: 15, fontFamily: t.typography.bodySemiBold, fontWeight: '600' },
  cancelBtn: { borderRadius: t.radius.button, paddingVertical: 11, alignItems: 'center', marginTop: 6, width: '100%' },
  cancelText: { color: t.colors.medium, fontSize: 14, fontFamily: t.typography.bodySemiBold },
  receiptContainer: { alignItems: 'center', paddingVertical: 6 },
  successBadge: { width: 68, height: 68, borderRadius: 34, backgroundColor: t.colors.successLight, justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  receiptTitle: { fontSize: 22, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  receiptSub: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium, textAlign: 'center', marginTop: 4, marginBottom: 16, lineHeight: 19 },
  receiptBox: { width: '100%', backgroundColor: t.colors.background, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: t.colors.border, marginBottom: 4 },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  receiptLabel: { fontSize: 12, fontFamily: t.typography.body, color: t.colors.medium },
  receiptValue: { fontSize: 13, fontFamily: t.typography.bodySemiBold, color: t.colors.dark },
  receiptValueBold: { fontSize: 15, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.success },
  receiptRef: { fontSize: 12, fontFamily: t.typography.bodyBold, color: t.colors.primary },
});

export default UpgradeModal;
