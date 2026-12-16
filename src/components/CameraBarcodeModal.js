import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
  TextInput,
  Platform,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../styles/designSystem';

const CameraBarcodeModal = ({ visible, onClose, onScanned }) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [manualCode, setManualCode] = useState('');
  const scannedLockRef = useRef(false);

  useEffect(() => {
    if (visible) {
      scannedLockRef.current = false;
      setManualCode('');
      if (Platform.OS !== 'web' && permission && !permission.granted && permission.canAskAgain) {
        requestPermission();
      }
    }
  }, [visible, permission, requestPermission]);

  const handleBarcodeScanned = ({ data }) => {
    if (scannedLockRef.current || !data) return;
    scannedLockRef.current = true;
    onScanned?.(String(data).trim());
    onClose?.();
  };

  const handleManualSubmit = () => {
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    onScanned?.(trimmed);
    onClose?.();
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={26} color={t.colors.dark} />
          </TouchableOpacity>
          <Text style={styles.title}>Scan Barcode</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.cameraArea}>
          {Platform.OS === 'web' ? (
            <View style={styles.permissionBox}>
              <Ionicons name="barcode-outline" size={56} color={t.colors.primary} />
              <Text style={styles.permissionTitle}>Barcode Input Ready</Text>
              <Text style={styles.permissionSub}>
                Use a USB/Bluetooth barcode scanner or enter the code below. (Open on Android/iOS
                for live camera barcode scanning.)
              </Text>
            </View>
          ) : !permission ? (
            <View style={styles.permissionBox}>
              <Text style={styles.permissionSub}>Checking camera permissions...</Text>
            </View>
          ) : !permission.granted ? (
            <View style={styles.permissionBox}>
              <Ionicons name="camera-outline" size={48} color={t.colors.white} />
              <Text style={[styles.permissionTitle, { color: t.colors.white }]}>
                Camera Permission Required
              </Text>
              <Text style={[styles.permissionSub, { color: '#CBD5E1' }]}>
                Allow camera access to scan product barcodes instantly.
              </Text>
              <TouchableOpacity style={styles.grantBtn} onPress={requestPermission}>
                <Text style={styles.grantBtnText}>Grant Camera Access</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.cameraWrapper}>
              <CameraView
                style={styles.camera}
                facing="back"
                onBarcodeScanned={handleBarcodeScanned}
                barcodeScannerSettings={{
                  barcodeTypes: [
                    'ean13',
                    'ean8',
                    'upc_a',
                    'upc_e',
                    'code128',
                    'code39',
                    'qr',
                  ],
                }}
              />
              <View pointerEvents="none" style={styles.reticleOverlay}>
                <View style={styles.reticleBox} />
                <Text style={styles.reticleHint}>Align barcode inside the frame</Text>
              </View>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.manualLabel}>Or type barcode manually</Text>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.manualInput}
              placeholder="e.g., SARI001 or 4800016644801"
              placeholderTextColor={t.colors.medium}
              value={manualCode}
              onChangeText={setManualCode}
              onSubmitEditing={handleManualSubmit}
              autoFocus={Platform.OS === 'web'}
              returnKeyType="done"
            />
            <TouchableOpacity style={styles.useBtn} onPress={handleManualSubmit}>
              <Text style={styles.useBtnText}>Use</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 48,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: t.colors.surface,
  },
  closeBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
  title: { fontSize: 18, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  cameraArea: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  cameraWrapper: { flex: 1, width: '100%' },
  camera: { flex: 1 },
  reticleOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  reticleBox: {
    width: 250,
    height: 150,
    borderRadius: 16,
    borderWidth: 2.5,
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  reticleHint: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: t.typography.bodyMedium,
    marginTop: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  permissionBox: {
    padding: 28,
    alignItems: 'center',
    backgroundColor: Platform.OS === 'web' ? t.colors.surface : 'transparent',
    borderRadius: 20,
    maxWidth: 340,
  },
  permissionTitle: {
    fontSize: 18,
    fontFamily: t.typography.heading,
    fontWeight: '800',
    color: t.colors.dark,
    marginTop: 12,
    textAlign: 'center',
  },
  permissionSub: {
    fontSize: 13,
    fontFamily: t.typography.body,
    color: t.colors.medium,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  grantBtn: {
    marginTop: 18,
    backgroundColor: t.colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: t.radius.button,
  },
  grantBtnText: { color: t.colors.white, fontSize: 15, fontFamily: t.typography.bodySemiBold },
  footer: {
    backgroundColor: t.colors.surface,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
  },
  manualLabel: {
    fontSize: 11,
    fontFamily: t.typography.bodyBold,
    color: t.colors.medium,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  manualRow: { flexDirection: 'row', gap: 8 },
  manualInput: {
    flex: 1,
    height: 44,
    backgroundColor: t.colors.background,
    borderRadius: t.radius.input,
    borderWidth: 1.5,
    borderColor: t.colors.border,
    paddingHorizontal: 12,
    fontSize: 15,
    fontFamily: t.typography.body,
    color: t.colors.dark,
  },
  useBtn: {
    backgroundColor: t.colors.primary,
    borderRadius: t.radius.input,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  useBtnText: { color: t.colors.white, fontSize: 15, fontFamily: t.typography.bodySemiBold },
});

export default CameraBarcodeModal;
