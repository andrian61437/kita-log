import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  Share,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { t } from '../styles/designSystem';
import FadeInView from '../components/FadeInView';
import UpgradeModal from '../components/UpgradeModal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import Toast from '../components/Toast';
import {
  FREE_MAX_BUSINESSES,
  FREE_MONTHLY_AI_LIMIT,
  PRO_MONTHLY_PRICE_PHP,
  buildReferralShareMessage,
  formatPlanDate,
} from '../utils/subscriptionUtils';

const FREE_FEATURES = [
  `Up to ${FREE_MAX_BUSINESSES} shops`,
  'POS, Stock & Utang ledger',
  'Offline mode with auto-sync queue',
  `${FREE_MONTHLY_AI_LIMIT} free AI chats & receipt scans / month`,
];

const PRO_FEATURES = [
  'Unlimited shops under one account',
  'Full KITA-LOG AI helper (unlimited chat & vision)',
  'Live cloud sync across phone & computer',
  'Easy GCash & Maya monthly payment',
];

const PILLARS = [
  {
    icon: 'wallet-outline',
    title: 'Pay Easily',
    sub: 'GCash & Maya',
    color: t.colors.primary,
    bg: t.colors.primaryLight,
  },
  {
    icon: 'people-outline',
    title: 'How We Grow',
    sub: 'FB MSME & store referrals',
    color: t.colors.secondary,
    bg: t.colors.secondaryLight,
  },
  {
    icon: 'cloud-done-outline',
    title: 'Low Running Cost',
    sub: 'Serverless Google Firebase',
    color: t.colors.success,
    bg: t.colors.successLight,
  },
];

const SubscriptionScreen = ({ onClose, navigation }) => {
  const insets = useSafeAreaInsets();
  const {
    businesses,
    activeBusiness,
    unlocked,
    subscriptionMeta,
    aiQuota,
    cancelPlan,
  } = useAuth();

  const [upgradeVisible, setUpgradeVisible] = useState(false);
  const [cancelConfirmVisible, setCancelConfirmVisible] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '', type: 'success' });

  const showToast = (message, type = 'success') =>
    setToast({ visible: true, message, type });

  const handleClose = () => {
    if (onClose) onClose();
    else navigation?.goBack?.();
  };

  const handleShareReferral = async () => {
    const message = buildReferralShareMessage({
      storeName: activeBusiness?.business_name || '',
    });

    if (Platform.OS === 'web') {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({
            title: 'KITA-LOG — Free Store, Stock & Utang App',
            text: message,
            url: 'https://kita-log.web.app',
          });
          return;
        }
      } catch {}
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(message);
          showToast('Referral link copied! Share it on FB MSME groups or Messenger.', 'success');
          return;
        }
      } catch {}
    }

    try {
      await Share.share({ message });
    } catch {
      showToast('Could not open share sheet right now.', 'error');
    }
  };

  const handleConfirmCancelPlan = async () => {
    setCancelConfirmVisible(false);
    await cancelPlan();
    showToast('Switched back to Free Plan (₱0 forever).', 'success');
  };

  const shopProgressPct = unlocked
    ? 100
    : Math.min(100, Math.round((businesses.length / FREE_MAX_BUSINESSES) * 100));
  const aiProgressPct = unlocked
    ? 100
    : Math.min(100, Math.round((aiQuota.used / FREE_MONTHLY_AI_LIMIT) * 100));

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.surface} />

      <View style={styles.header}>
        <TouchableOpacity onPress={handleClose} style={styles.backBtn} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color={t.colors.dark} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Plan & Billing</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
      >
        <FadeInView style={styles.innerWrap}>
          {/* Current Plan Overview Card */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.planIdentityRow}>
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: unlocked ? t.colors.primaryLight : t.colors.background },
                  ]}
                >
                  <Ionicons
                    name={unlocked ? 'diamond-outline' : 'layers-outline'}
                    size={20}
                    color={t.colors.primary}
                  />
                </View>
                <View>
                  <Text style={styles.kicker}>CURRENT PLAN</Text>
                  <Text style={styles.currentPlanName}>
                    {unlocked ? 'KITA-LOG Pro' : 'Free Plan'}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.pillBadge,
                  unlocked ? styles.pillBadgeSuccess : styles.pillBadgePrimary,
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={13}
                  color={unlocked ? t.colors.success : t.colors.primary}
                />
                <Text
                  style={[
                    styles.pillBadgeText,
                    { color: unlocked ? t.colors.success : t.colors.primary },
                  ]}
                >
                  {unlocked ? `₱${PRO_MONTHLY_PRICE_PHP} / mo` : '₱0 Forever'}
                </Text>
              </View>
            </View>

            <View style={styles.metersGrid}>
              <View style={styles.meterBox}>
                <View style={styles.meterLabelRow}>
                  <Text style={styles.meterTitle}>Shops</Text>
                  <Text style={styles.meterCount}>
                    {unlocked
                      ? `${businesses.length} • Unlimited`
                      : `${businesses.length} / ${FREE_MAX_BUSINESSES}`}
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${shopProgressPct}%`,
                        backgroundColor: t.colors.primary,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.meterBox}>
                <View style={styles.meterLabelRow}>
                  <Text style={styles.meterTitle}>AI Helper ({aiQuota.monthKey})</Text>
                  <Text style={styles.meterCount}>
                    {unlocked
                      ? `${aiQuota.used} used • Unlimited`
                      : `${aiQuota.used} / ${FREE_MONTHLY_AI_LIMIT} free`}
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${aiProgressPct}%`,
                        backgroundColor:
                          !unlocked && !aiQuota.allowed ? t.colors.danger : t.colors.primary,
                      },
                    ]}
                  />
                </View>
              </View>
            </View>

            {unlocked && subscriptionMeta ? (
              <View style={styles.billingSummaryBox}>
                <View style={styles.billingRow}>
                  <Text style={styles.billingKey}>Payment Wallet</Text>
                  <Text style={styles.billingVal}>
                    {subscriptionMeta.provider} ({subscriptionMeta.masked_mobile})
                  </Text>
                </View>
                <View style={styles.billingRow}>
                  <Text style={styles.billingKey}>Reference</Text>
                  <Text style={styles.billingVal} numberOfLines={1}>
                    {subscriptionMeta.reference}
                  </Text>
                </View>
                <View style={[styles.billingRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
                  <Text style={styles.billingKey}>Next Renewal</Text>
                  <Text style={styles.billingVal}>
                    {formatPlanDate(subscriptionMeta.renews_at)}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>

          {/* Plan Comparison Cards — Uniform Design Language */}
          <Text style={styles.sectionHeading}>Simple, Fair & Built to Scale</Text>

          <View style={styles.tierGrid}>
            {/* Free Plan Card */}
            <View style={[styles.tierCard, !unlocked && styles.tierCardSelected]}>
              <View style={styles.tierTopRow}>
                <View style={styles.tierHeaderLeft}>
                  <View style={[styles.tierIconBox, { backgroundColor: t.colors.primaryLight }]}>
                    <Ionicons name="storefront-outline" size={18} color={t.colors.primary} />
                  </View>
                  <Text style={styles.tierTag}>FREE PLAN</Text>
                </View>
                <View
                  style={[
                    styles.pillBadge,
                    !unlocked ? styles.pillBadgeSuccess : styles.pillBadgeNeutral,
                  ]}
                >
                  <Text
                    style={[
                      styles.pillBadgeText,
                      { color: !unlocked ? t.colors.success : t.colors.medium },
                    ]}
                  >
                    {!unlocked ? 'ACTIVE' : 'STARTER'}
                  </Text>
                </View>
              </View>

              <View style={styles.tierPriceRow}>
                <Text style={styles.tierPrice}>₱0</Text>
                <Text style={styles.tierCycle}>forever</Text>
              </View>

              <View style={styles.divider} />

              <View style={styles.featureList}>
                {FREE_FEATURES.map((f) => (
                  <View key={f} style={styles.featureRow}>
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={t.colors.primary}
                      style={styles.featureIcon}
                    />
                    <Text style={styles.featureText}>{f}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.neutralFooterBtn}>
                <Ionicons
                  name={!unlocked ? 'checkmark-circle' : 'layers-outline'}
                  size={17}
                  color={!unlocked ? t.colors.primary : t.colors.medium}
                />
                <Text
                  style={[
                    styles.neutralFooterText,
                    !unlocked && { color: t.colors.primary },
                  ]}
                >
                  {!unlocked ? 'Current Plan' : 'Included in Pro'}
                </Text>
              </View>
            </View>

            {/* Pro Plan Card */}
            <View style={[styles.tierCard, unlocked && styles.tierCardSelected]}>
              <View style={styles.tierTopRow}>
                <View style={styles.tierHeaderLeft}>
                  <View style={[styles.tierIconBox, { backgroundColor: t.colors.secondaryLight }]}>
                    <Ionicons name="sparkles-outline" size={18} color={t.colors.secondary} />
                  </View>
                  <Text style={styles.tierTag}>PRO PLAN</Text>
                </View>
                <View
                  style={[
                    styles.pillBadge,
                    unlocked ? styles.pillBadgeSuccess : styles.pillBadgeSecondary,
                  ]}
                >
                  <Text
                    style={[
                      styles.pillBadgeText,
                      { color: unlocked ? t.colors.success : t.colors.secondary },
                    ]}
                  >
                    {unlocked ? 'ACTIVE' : 'MOST POPULAR'}
                  </Text>
                </View>
              </View>

              <View style={styles.tierPriceRow}>
                <Text style={styles.tierPrice}>₱{PRO_MONTHLY_PRICE_PHP}</Text>
                <Text style={styles.tierCycle}>per month</Text>
              </View>

              <View style={styles.divider} />

              <View style={styles.featureList}>
                {PRO_FEATURES.map((f) => (
                  <View key={f} style={styles.featureRow}>
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={t.colors.primary}
                      style={styles.featureIcon}
                    />
                    <Text style={styles.featureText}>{f}</Text>
                  </View>
                ))}
              </View>

              {unlocked ? (
                <View style={styles.proActiveActions}>
                  <View style={styles.activeFooterBtn}>
                    <Ionicons name="checkmark-circle" size={17} color={t.colors.success} />
                    <Text style={styles.activeFooterText}>Current Plan</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.cancelOutlineBtn}
                    onPress={() => setCancelConfirmVisible(true)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.cancelOutlineText}>Cancel Pro Plan</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.primaryCtaBtn}
                  onPress={() => setUpgradeVisible(true)}
                  activeOpacity={0.85}
                >
                  <Ionicons name="rocket-outline" size={18} color={t.colors.white} />
                  <Text style={styles.primaryCtaText}>Upgrade with GCash or Maya</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* How We Grow — Referral Share Card */}
          <View style={styles.card}>
            <View style={styles.referralRow}>
              <View style={[styles.iconBox, { backgroundColor: t.colors.primaryLight }]}>
                <Ionicons name="share-social-outline" size={20} color={t.colors.primary} />
              </View>
              <View style={styles.referralBody}>
                <Text style={styles.referralTitle}>Invite a Fellow Store Owner</Text>
                <Text style={styles.referralDesc}>
                  Help neighborhood sari-sari stores & FB MSME groups ditch paper notebooks—free
                  forever for up to 2 shops.
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.secondaryCtaBtn}
              onPress={handleShareReferral}
              activeOpacity={0.85}
            >
              <Ionicons name="paper-plane-outline" size={16} color={t.colors.primary} />
              <Text style={styles.secondaryCtaText}>Share Free KITA-LOG Link</Text>
            </TouchableOpacity>
          </View>

          {/* 3-Pillar Grid — Matching Dashboard Stat Cards */}
          <View style={styles.pillarsGrid}>
            {PILLARS.map((p) => (
              <View key={p.title} style={styles.pillarCard}>
                <View style={[styles.pillarIconBox, { backgroundColor: p.bg }]}>
                  <Ionicons name={p.icon} size={18} color={p.color} />
                </View>
                <View style={styles.pillarTextCol}>
                  <Text style={styles.pillarTitle}>{p.title}</Text>
                  <Text style={styles.pillarSub}>{p.sub}</Text>
                </View>
              </View>
            ))}
          </View>
        </FadeInView>
      </ScrollView>

      <UpgradeModal
        visible={upgradeVisible}
        onClose={() => setUpgradeVisible(false)}
        onUpgraded={(receipt) =>
          showToast(
            `Welcome to KITA-LOG Pro! Paid via ${receipt?.provider || 'e-wallet'}.`,
            'success'
          )
        }
      />

      <ConfirmDeleteModal
        visible={cancelConfirmVisible}
        title="Cancel KITA-LOG Pro?"
        message="You will return to the Free Plan (up to 2 shops and 5 free AI uses per month). Your existing store records stay safe."
        confirmText="Cancel Pro"
        onCancel={() => setCancelConfirmVisible(false)}
        onConfirm={handleConfirmCancelPlan}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: t.colors.surface,
    paddingHorizontal: t.spacing.lg,
    paddingBottom: t.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
  },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-start' },
  headerTitle: {
    fontSize: 20,
    fontFamily: t.typography.heading,
    fontWeight: '800',
    color: t.colors.dark,
  },
  scrollContent: { paddingHorizontal: t.spacing.lg, paddingTop: t.spacing.lg },
  innerWrap: { width: '100%', maxWidth: 640, alignSelf: 'center' },

  card: {
    backgroundColor: t.colors.surface,
    borderRadius: 20,
    padding: t.spacing.xl,
    borderWidth: 1,
    borderColor: t.colors.border,
    marginBottom: t.spacing.lg,
    ...t.shadows.sm,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: t.spacing.lg,
    gap: 8,
  },
  planIdentityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  kicker: {
    fontSize: 11,
    fontFamily: t.typography.bodyBold,
    fontWeight: '700',
    color: t.colors.medium,
    letterSpacing: 0.6,
  },
  currentPlanName: {
    fontSize: 20,
    fontFamily: t.typography.heading,
    fontWeight: '800',
    color: t.colors.dark,
    marginTop: 1,
  },

  pillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: t.radius.pill,
  },
  pillBadgePrimary: { backgroundColor: t.colors.primaryLight },
  pillBadgeSecondary: { backgroundColor: t.colors.secondaryLight },
  pillBadgeSuccess: { backgroundColor: t.colors.successLight },
  pillBadgeNeutral: { backgroundColor: t.colors.background },
  pillBadgeText: {
    fontSize: 11,
    fontFamily: t.typography.bodyBold,
    fontWeight: '700',
    letterSpacing: 0.4,
  },

  metersGrid: { gap: 10 },
  meterBox: {
    backgroundColor: t.colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  meterLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  meterTitle: { fontSize: 12, fontFamily: t.typography.bodySemiBold, color: t.colors.dark },
  meterCount: { fontSize: 12, fontFamily: t.typography.bodyBold, color: t.colors.primary },
  progressTrack: {
    height: 6,
    backgroundColor: t.colors.border,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 3 },

  billingSummaryBox: {
    marginTop: 12,
    backgroundColor: t.colors.background,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: t.colors.border,
    gap: 8,
  },
  billingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
    gap: 12,
  },
  billingKey: { fontSize: 12, fontFamily: t.typography.body, color: t.colors.medium },
  billingVal: {
    fontSize: 12,
    fontFamily: t.typography.bodySemiBold,
    color: t.colors.dark,
    flexShrink: 1,
    textAlign: 'right',
  },

  sectionHeading: {
    fontSize: 18,
    fontFamily: t.typography.heading,
    fontWeight: '800',
    color: t.colors.dark,
    marginBottom: t.spacing.md,
  },

  tierGrid: { gap: t.spacing.md, marginBottom: t.spacing.lg },
  tierCard: {
    backgroundColor: t.colors.surface,
    borderRadius: 20,
    padding: t.spacing.xl,
    borderWidth: 1,
    borderColor: t.colors.border,
    ...t.shadows.sm,
  },
  tierCardSelected: {
    borderWidth: 1.5,
    borderColor: t.colors.primary,
  },
  tierTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  tierHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tierIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tierTag: {
    fontSize: 13,
    fontFamily: t.typography.heading,
    fontWeight: '800',
    color: t.colors.dark,
    letterSpacing: 0.4,
  },
  tierPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  tierPrice: {
    fontSize: 32,
    fontFamily: t.typography.heading,
    fontWeight: '800',
    color: t.colors.dark,
  },
  tierCycle: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium },
  divider: {
    height: 1,
    backgroundColor: t.colors.border,
    marginVertical: 14,
  },
  featureList: { gap: 10, marginBottom: 16 },
  featureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  featureIcon: { marginTop: 1 },
  featureText: {
    fontSize: 13,
    fontFamily: t.typography.bodyMedium,
    color: t.colors.dark,
    lineHeight: 20,
    flex: 1,
  },

  neutralFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: t.radius.button,
    backgroundColor: t.colors.background,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  neutralFooterText: {
    fontSize: 14,
    fontFamily: t.typography.bodySemiBold,
    color: t.colors.medium,
  },
  activeFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: t.radius.button,
    backgroundColor: t.colors.successLight,
    borderWidth: 1,
    borderColor: `${t.colors.success}40`,
  },
  activeFooterText: {
    fontSize: 14,
    fontFamily: t.typography.bodySemiBold,
    color: t.colors.success,
  },
  proActiveActions: { gap: 10 },
  cancelOutlineBtn: {
    height: 42,
    borderRadius: t.radius.button,
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelOutlineText: {
    fontSize: 13,
    fontFamily: t.typography.bodySemiBold,
    color: t.colors.danger,
  },
  primaryCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    backgroundColor: t.colors.primary,
    borderRadius: t.radius.button,
    ...t.shadows.sm,
  },
  primaryCtaText: {
    color: t.colors.white,
    fontSize: 14,
    fontFamily: t.typography.bodySemiBold,
    fontWeight: '600',
  },

  referralRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 14 },
  referralBody: { flex: 1 },
  referralTitle: {
    fontSize: 15,
    fontFamily: t.typography.heading,
    fontWeight: '800',
    color: t.colors.dark,
  },
  referralDesc: {
    fontSize: 13,
    fontFamily: t.typography.body,
    color: t.colors.medium,
    lineHeight: 19,
    marginTop: 3,
  },
  secondaryCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    backgroundColor: t.colors.primaryLight,
    borderRadius: t.radius.button,
  },
  secondaryCtaText: {
    fontSize: 14,
    fontFamily: t.typography.bodySemiBold,
    color: t.colors.primary,
  },

  pillarsGrid: { gap: 10 },
  pillarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: t.colors.surface,
    borderRadius: 16,
    padding: t.spacing.lg,
    borderWidth: 1,
    borderColor: t.colors.border,
    ...t.shadows.sm,
  },
  pillarIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillarTextCol: { flex: 1 },
  pillarTitle: {
    fontSize: 14,
    fontFamily: t.typography.bodySemiBold,
    fontWeight: '600',
    color: t.colors.dark,
  },
  pillarSub: {
    fontSize: 12,
    fontFamily: t.typography.body,
    color: t.colors.medium,
    marginTop: 2,
  },
});

export default SubscriptionScreen;
