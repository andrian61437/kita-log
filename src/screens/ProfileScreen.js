import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { t } from '../styles/designSystem';
import PressableScale from '../components/PressableScale';
import FadeInView from '../components/FadeInView';
import Modal from '../components/Modal';
import UserAvatar from '../components/UserAvatar';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const ProfileScreen = ({
  navigation,
  onClose,
  onPersonalPress,
  onSecurityPress,
  onPreferencesPress,
  onReportsPress,
  onBackupPress,
  onRecurringPress,
  onChatPress,
  onNotificationsPress,
}) => {
  const insets = useSafeAreaInsets();
  const { user, settings, profileCustomization, unlocked, aiQuota, logout } = useAuth();
  const [helpModalVisible, setHelpModalVisible] = useState(false);

  const handleClose = () => {
    if (onClose) onClose();
    else navigation?.goBack?.();
  };

  const menuItems = [
    {
      icon: 'diamond-outline',
      label: 'Plan & Billing',
      subtitle: unlocked
        ? 'Pro Plan Active (₱199/mo)'
        : `Free Plan • ${aiQuota.remaining}/5 AI left`,
      action: () => navigation?.navigate?.('Subscription'),
      color: '#F97316',
    },
    {
      icon: 'person-outline',
      label: 'Customize Profile',
      subtitle: 'Photo, color, role & bio',
      action: onPersonalPress || (() => navigation?.navigate?.('PersonalInfo')),
      color: t.colors.primary,
    },
    {
      icon: 'shield-checkmark-outline',
      label: 'Security',
      subtitle: 'Change password',
      action: onSecurityPress || (() => navigation?.navigate?.('Security')),
      color: t.colors.success,
    },
    {
      icon: 'options-outline',
      label: 'Preferences',
      subtitle: 'Currency, date format',
      action: onPreferencesPress || (() => navigation?.navigate?.('Preferences')),
      color: t.colors.secondary,
    },
    {
      icon: 'book-outline',
      label: 'Lista / Utang',
      subtitle: 'Customer credit ledger',
      action: () => navigation?.navigate?.('Utang'),
      color: '#F97316',
    },
    {
      icon: 'repeat-outline',
      label: 'Recurring',
      subtitle: 'Manage recurring bills',
      action: onRecurringPress || (() => navigation?.navigate?.('Recurring')),
      color: '#8B5CF6',
    },
    {
      icon: 'bar-chart-outline',
      label: 'Reports',
      subtitle: 'Export CSV, PDF & trends',
      action: onReportsPress || (() => navigation?.navigate?.('Reports')),
      color: '#EC4899',
    },
    {
      icon: 'cloud-upload-outline',
      label: 'Backup & Restore',
      subtitle: 'Export or import JSON',
      action: onBackupPress || (() => navigation?.navigate?.('Backup')),
      color: '#14B8A6',
    },
    {
      icon: 'sparkles-outline',
      label: 'KITA-LOG AI',
      subtitle: 'Ask your business advisor',
      action: onChatPress || (() => navigation?.navigate?.('Chatbot')),
      color: '#2563EB',
    },
    {
      icon: 'notifications-outline',
      label: 'Notifications',
      subtitle: 'Alerts & daily summaries',
      action: onNotificationsPress || (() => navigation?.navigate?.('Notifications')),
      color: '#F59E0B',
    },
    {
      icon: 'help-circle-outline',
      label: 'Help & Support',
      subtitle: 'FAQs & support email',
      action: () => setHelpModalVisible(true),
      color: '#6366F1',
    },
  ];

  const openPersonalInfo = onPersonalPress || (() => navigation?.navigate?.('PersonalInfo'));

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.surface} />

      <View style={styles.header}>
        <TouchableOpacity onPress={handleClose} style={styles.backBtn} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color={t.colors.dark} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Profile</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <FadeInView>
          <View style={styles.userCard}>
            <TouchableOpacity
              style={styles.avatarContainer}
              onPress={openPersonalInfo}
              activeOpacity={0.8}
              accessibilityLabel="Customize profile photo and avatar color"
            >
              <UserAvatar
                photoUri={profileCustomization?.photo_uri}
                color={settings?.avatar_color || t.colors.primary}
                username={user?.username}
                email={user?.email}
                size={84}
                style={styles.avatarShadow}
              />
              <View style={styles.avatarEditBadge}>
                <Ionicons name="camera" size={13} color={t.colors.white} />
              </View>
            </TouchableOpacity>

            <Text style={styles.userName}>{user?.username || 'User'}</Text>
            <Text style={styles.userEmail}>{user?.email || ''}</Text>

            {profileCustomization?.bio ? (
              <Text style={styles.userBio}>{profileCustomization.bio}</Text>
            ) : null}

            <View style={styles.badgesRow}>
              <View style={styles.roleBadge}>
                <Ionicons name="ribbon-outline" size={13} color={t.colors.primary} />
                <Text style={styles.roleBadgeText}>
                  {profileCustomization?.role || 'Store Owner'}
                </Text>
              </View>

              {user?.company_name ? (
                <View style={styles.companyBadge}>
                  <Ionicons name="business-outline" size={13} color={t.colors.primary} />
                  <Text style={styles.companyText}>{user.company_name}</Text>
                </View>
              ) : null}
            </View>

            <TouchableOpacity
              style={[styles.planBadge, unlocked ? styles.planBadgePro : styles.planBadgeFree]}
              onPress={() => navigation?.navigate?.('Subscription')}
              activeOpacity={0.8}
            >
              <Ionicons
                name={unlocked ? 'sparkles' : 'rocket-outline'}
                size={13}
                color={unlocked ? t.colors.secondary : t.colors.primary}
              />
              <Text
                style={[
                  styles.planBadgeText,
                  { color: unlocked ? t.colors.secondary : t.colors.primary },
                ]}
              >
                {unlocked ? 'PRO PLAN • ₱199/mo' : 'FREE PLAN • Upgrade to Pro (₱199/mo)'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.menuGrid}>
            {menuItems.map((item) => (
              <PressableScale
                key={item.label}
                onPress={item.action}
                style={styles.menuCard}
                activeOpacity={0.8}
              >
                <View style={[styles.menuIcon, { backgroundColor: `${item.color}15` }]}>
                  <Ionicons name={item.icon} size={22} color={item.color} />
                </View>
                <Text style={styles.menuLabel} numberOfLines={1}>
                  {item.label}
                </Text>
                <Text style={styles.menuSubtitle} numberOfLines={1}>
                  {item.subtitle}
                </Text>
                <View style={styles.menuArrow}>
                  <Ionicons name="chevron-forward" size={16} color={t.colors.medium} />
                </View>
              </PressableScale>
            ))}
          </View>

          <PressableScale onPress={logout} style={styles.logoutBtn}>
            <Ionicons name="log-out-outline" size={20} color={t.colors.danger} />
            <Text style={styles.logoutText}>Logout</Text>
          </PressableScale>

          <Text style={styles.versionText}>KITA-LOG v1.0.2</Text>
        </FadeInView>
      </ScrollView>

      <Modal
        visible={helpModalVisible}
        onClose={() => setHelpModalVisible(false)}
        title="Help & Support"
      >
        <View>
          <Text style={styles.helpText}>
            Need assistance with your KITA-LOG account, backups, or business tracking?
          </Text>
          <Text style={styles.helpContact}>Email: support@kita-log.com</Text>
          <TouchableOpacity
            style={styles.helpCloseBtn}
            onPress={() => setHelpModalVisible(false)}
          >
            <Text style={styles.helpCloseText}>Close</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: t.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.colors.surface, paddingHorizontal: t.spacing.lg, paddingBottom: t.spacing.md, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-start' },
  headerTitle: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  scrollContent: { paddingHorizontal: t.spacing.lg, paddingTop: t.spacing.xl },
  userCard: { backgroundColor: t.colors.surface, borderRadius: 24, padding: t.spacing.xxl, alignItems: 'center', borderWidth: 1, borderColor: t.colors.border, ...t.shadows.md, marginBottom: t.spacing.xl },
  avatarContainer: { position: 'relative', marginBottom: t.spacing.md },
  avatarShadow: { ...t.shadows.md },
  avatarEditBadge: { position: 'absolute', bottom: 0, right: 0, width: 28, height: 28, borderRadius: 14, backgroundColor: t.colors.dark, justifyContent: 'center', alignItems: 'center', borderWidth: 2.5, borderColor: t.colors.surface },
  userName: { fontSize: 22, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginBottom: 4 },
  userEmail: { fontSize: 14, fontFamily: t.typography.body, color: t.colors.medium, marginBottom: t.spacing.sm },
  userBio: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium, textAlign: 'center', lineHeight: 19, marginBottom: t.spacing.sm, paddingHorizontal: t.spacing.md },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 2 },
  roleBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border, paddingHorizontal: 12, paddingVertical: 4, borderRadius: t.radius.pill },
  roleBadgeText: { fontSize: 12, fontFamily: t.typography.bodySemiBold, color: t.colors.dark },
  companyBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.colors.primaryLight, paddingHorizontal: 12, paddingVertical: 4, borderRadius: t.radius.pill },
  companyText: { fontSize: 12, fontFamily: t.typography.bodyMedium, color: t.colors.primary },
  planBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingHorizontal: 14, paddingVertical: 6, borderRadius: t.radius.pill },
  planBadgeFree: { backgroundColor: t.colors.primaryLight },
  planBadgePro: { backgroundColor: t.colors.secondaryLight },
  planBadgeText: { fontSize: 12, fontFamily: t.typography.bodyBold, fontWeight: '700' },
  menuGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md, marginBottom: t.spacing.xl },
  menuCard: { flex: 1, minWidth: (SCREEN_WIDTH - 48 - t.spacing.md) / 2, backgroundColor: t.colors.surface, borderRadius: 16, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, ...t.shadows.sm, position: 'relative' },
  menuIcon: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginBottom: t.spacing.sm },
  menuLabel: { fontSize: 15, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.dark, marginBottom: 2 },
  menuSubtitle: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium, opacity: 0.8 },
  menuArrow: { position: 'absolute', top: t.spacing.md, right: t.spacing.md },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: t.spacing.md, backgroundColor: t.colors.surface, borderRadius: t.radius.button, borderWidth: 1, borderColor: t.colors.border, paddingVertical: 16, marginBottom: t.spacing.xl, ...t.shadows.sm },
  logoutText: { fontSize: 16, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.danger },
  versionText: { textAlign: 'center', fontSize: 12, fontFamily: t.typography.body, color: t.colors.medium, opacity: 0.6 },
  helpText: { fontSize: 14, fontFamily: t.typography.body, color: t.colors.dark, lineHeight: 20, marginBottom: 12 },
  helpContact: { fontSize: 15, fontFamily: t.typography.bodySemiBold, color: t.colors.primary, marginBottom: 20 },
  helpCloseBtn: { backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: 12, alignItems: 'center' },
  helpCloseText: { color: t.colors.white, fontSize: 15, fontFamily: t.typography.bodySemiBold },
});

export default ProfileScreen;
