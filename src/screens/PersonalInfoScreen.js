import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  ScrollView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../context/AuthContext';
import { t } from '../styles/designSystem';
import Toast from '../components/Toast';
import FadeInView from '../components/FadeInView';
import UserAvatar from '../components/UserAvatar';
import { AVATAR_COLORS, OWNER_ROLES } from '../utils/profileUtils';

const PersonalInfoScreen = ({ onClose, navigation }) => {
  const insets = useSafeAreaInsets();
  const {
    user,
    settings,
    profileCustomization,
    updateUserProfile,
    updateSettings,
    updateProfileCustomization,
  } = useAuth();

  const [form, setForm] = useState({
    username: '',
    email: '',
    company: '',
    role: OWNER_ROLES[0],
    bio: '',
    avatarColor: t.colors.primary,
    photoUri: null,
  });
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '', type: 'success' });

  const handleClose = () => {
    if (onClose) onClose();
    else navigation?.goBack?.();
  };

  useEffect(() => {
    setForm({
      username: user?.username || '',
      email: user?.email || '',
      company: user?.company_name || '',
      role: profileCustomization?.role || OWNER_ROLES[0],
      bio: profileCustomization?.bio || '',
      avatarColor: settings?.avatar_color || t.colors.primary,
      photoUri: profileCustomization?.photo_uri || null,
    });
  }, [user, settings, profileCustomization]);

  const showToast = (msg, type = 'success') =>
    setToast({ visible: true, message: msg, type });

  const handlePickPhoto = async (useCamera = false) => {
    try {
      let result;
      if (useCamera && Platform.OS !== 'web') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showToast('Camera permission denied', 'error');
          return;
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.45,
          base64: true,
        });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.45,
          base64: true,
        });
      }

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const mime = asset.mimeType || 'image/jpeg';
      const dataUri = asset.base64 ? `data:${mime};base64,${asset.base64}` : asset.uri;
      setForm((prev) => ({ ...prev, photoUri: dataUri }));
    } catch (e) {
      console.warn('Profile photo pick error:', e?.message);
      showToast('Could not select photo right now', 'error');
    }
  };

  const handleSave = async () => {
    if (!form.username.trim()) {
      showToast('Username is required', 'error');
      return;
    }
    setLoading(true);
    try {
      await Promise.all([
        updateUserProfile({
          username: form.username.trim(),
          company_name: form.company.trim(),
        }),
        updateSettings({
          avatar_color: form.avatarColor,
        }),
        updateProfileCustomization({
          photo_uri: form.photoUri,
          role: form.role,
          bio: form.bio.trim(),
        }),
      ]);
      showToast('Profile customized & saved!', 'success');
      setTimeout(() => handleClose(), 400);
    } catch (e) {
      console.warn('Profile save error:', e?.message);
      showToast('Save failed — please try again', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.surface} />
      <View style={styles.header}>
        <TouchableOpacity onPress={handleClose} style={styles.backBtn} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color={t.colors.dark} />
        </TouchableOpacity>
        <Text style={styles.title}>Customize Profile</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <FadeInView style={styles.innerWrap}>
          {/* Live Avatar & Photo Customization Card */}
          <View style={styles.card}>
            <View style={styles.previewCenter}>
              <UserAvatar
                photoUri={form.photoUri}
                color={form.avatarColor}
                username={form.username}
                email={form.email}
                size={92}
                style={styles.avatarShadow}
              />
              <Text style={styles.previewName}>{form.username.trim() || 'Your Name'}</Text>
              <View style={styles.previewRolePill}>
                <Ionicons name="ribbon-outline" size={13} color={t.colors.primary} />
                <Text style={styles.previewRoleText}>{form.role}</Text>
              </View>
            </View>

            <View style={styles.photoActionsRow}>
              <TouchableOpacity
                style={styles.photoBtn}
                onPress={() => handlePickPhoto(false)}
                activeOpacity={0.8}
              >
                <Ionicons name="image-outline" size={16} color={t.colors.primary} />
                <Text style={styles.photoBtnText}>
                  {form.photoUri ? 'Change Photo' : 'Upload Photo'}
                </Text>
              </TouchableOpacity>

              {Platform.OS !== 'web' ? (
                <TouchableOpacity
                  style={styles.photoBtn}
                  onPress={() => handlePickPhoto(true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="camera-outline" size={16} color={t.colors.primary} />
                  <Text style={styles.photoBtnText}>Camera</Text>
                </TouchableOpacity>
              ) : null}

              {form.photoUri ? (
                <TouchableOpacity
                  style={[styles.photoBtn, styles.removePhotoBtn]}
                  onPress={() => setForm((prev) => ({ ...prev, photoUri: null }))}
                  activeOpacity={0.8}
                >
                  <Ionicons name="trash-outline" size={15} color={t.colors.danger} />
                  <Text style={styles.removePhotoText}>Remove</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.divider} />

            <Text style={styles.label}>Avatar Accent Color</Text>
            <View style={styles.swatchRow}>
              {AVATAR_COLORS.map((swatch) => {
                const selected = form.avatarColor.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <TouchableOpacity
                    key={swatch.hex}
                    style={[
                      styles.swatchCircle,
                      { backgroundColor: swatch.hex },
                      selected && styles.swatchSelected,
                    ]}
                    onPress={() => setForm((prev) => ({ ...prev, avatarColor: swatch.hex }))}
                    activeOpacity={0.8}
                    accessibilityLabel={swatch.name}
                  >
                    {selected ? (
                      <Ionicons name="checkmark" size={18} color={t.colors.white} />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Identity Details Card */}
          <View style={styles.card}>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Display Name / Username</Text>
              <TextInput
                style={styles.input}
                value={form.username}
                onChangeText={(x) => setForm((prev) => ({ ...prev, username: x }))}
                placeholder="e.g., Aling Nena"
                placeholderTextColor={t.colors.medium}
                maxLength={100}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Email Address</Text>
              <TextInput
                style={[styles.input, styles.inputDisabled]}
                value={form.email}
                editable={false}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Company / Store Group</Text>
              <TextInput
                style={styles.input}
                value={form.company}
                onChangeText={(x) => setForm((prev) => ({ ...prev, company: x }))}
                placeholder="e.g., Nena Retail Ventures"
                placeholderTextColor={t.colors.medium}
                maxLength={150}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Your Store Role</Text>
              <View style={styles.roleChipRow}>
                {OWNER_ROLES.map((roleOption) => {
                  const active = form.role === roleOption;
                  return (
                    <TouchableOpacity
                      key={roleOption}
                      style={[styles.roleChip, active && styles.roleChipActive]}
                      onPress={() => setForm((prev) => ({ ...prev, role: roleOption }))}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.roleChipText, active && styles.roleChipTextActive]}>
                        {roleOption}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={[styles.inputGroup, { marginBottom: 4 }]}>
              <View style={styles.bioLabelRow}>
                <Text style={styles.label}>Short Bio / Store Tagline</Text>
                <Text style={styles.charCount}>{form.bio.length}/140</Text>
              </View>
              <TextInput
                style={[styles.input, styles.bioInput]}
                value={form.bio}
                onChangeText={(x) => setForm((prev) => ({ ...prev, bio: x }))}
                placeholder="e.g., Neighborhood sari-sari store & GCash hub"
                placeholderTextColor={t.colors.medium}
                multiline
                maxLength={140}
                textAlignVertical="top"
              />
            </View>
          </View>

          <TouchableOpacity
            style={[styles.saveBtn, loading && { opacity: 0.7 }]}
            onPress={handleSave}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={t.colors.white} />
            ) : (
              <>
                <Ionicons name="checkmark-circle-outline" size={19} color={t.colors.white} />
                <Text style={styles.saveText}>Save Profile Changes</Text>
              </>
            )}
          </TouchableOpacity>
        </FadeInView>
      </ScrollView>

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
    paddingVertical: t.spacing.md,
    paddingHorizontal: t.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
  },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-start' },
  title: { fontSize: 19, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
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
  previewCenter: { alignItems: 'center', marginBottom: 16 },
  avatarShadow: { ...t.shadows.md },
  previewName: {
    fontSize: 19,
    fontFamily: t.typography.heading,
    fontWeight: '800',
    color: t.colors.dark,
    marginTop: 10,
  },
  previewRolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: t.colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: t.radius.pill,
    marginTop: 6,
  },
  previewRoleText: { fontSize: 12, fontFamily: t.typography.bodySemiBold, color: t.colors.primary },
  photoActionsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: t.colors.primaryLight,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: t.radius.button,
  },
  photoBtnText: { fontSize: 13, fontFamily: t.typography.bodySemiBold, color: t.colors.primary },
  removePhotoBtn: { backgroundColor: t.colors.dangerLight },
  removePhotoText: { fontSize: 13, fontFamily: t.typography.bodySemiBold, color: t.colors.danger },
  divider: { height: 1, backgroundColor: t.colors.border, marginVertical: 16 },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 4,
  },
  swatchCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatchSelected: {
    borderWidth: 3,
    borderColor: t.colors.surface,
    ...t.shadows.md,
  },
  inputGroup: { marginBottom: t.spacing.lg },
  label: {
    fontSize: 11,
    fontFamily: t.typography.bodyBold,
    fontWeight: '700',
    color: t.colors.medium,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  input: {
    backgroundColor: t.colors.background,
    borderRadius: t.radius.input,
    borderWidth: 1.5,
    borderColor: t.colors.border,
    paddingHorizontal: t.spacing.md,
    paddingVertical: 0,
    textAlignVertical: 'center',
    fontSize: 15,
    fontFamily: t.typography.body,
    color: t.colors.dark,
    height: 48,
  },
  inputDisabled: { opacity: 0.75, color: t.colors.medium },
  roleChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  roleChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: t.radius.pill,
    backgroundColor: t.colors.background,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  roleChipActive: {
    backgroundColor: t.colors.primary,
    borderColor: t.colors.primary,
  },
  roleChipText: { fontSize: 12, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  roleChipTextActive: { color: t.colors.white, fontFamily: t.typography.bodySemiBold },
  bioLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  charCount: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium, marginBottom: 8 },
  bioInput: {
    height: 84,
    paddingTop: 10,
    paddingBottom: 10,
    lineHeight: 20,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: t.colors.primary,
    borderRadius: t.radius.button,
    height: 50,
    ...t.shadows.sm,
  },
  saveText: { color: t.colors.white, fontSize: 15, fontFamily: t.typography.bodySemiBold, fontWeight: '600' },
});

export default PersonalInfoScreen;
