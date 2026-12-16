import React, { useEffect, useRef } from 'react';
import { Animated, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../styles/designSystem';

const Toast = ({ message, visible, type = 'success', onHide }) => {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 250, useNativeDriver: true }),
        Animated.spring(translateY, { toValue: 0, damping: 15, stiffness: 150, useNativeDriver: true }),
      ]).start();
      const timer = setTimeout(() => {
        Animated.parallel([
          Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: true }),
          Animated.timing(translateY, { toValue: 20, duration: 250, useNativeDriver: true }),
        ]).start(() => onHide && onHide());
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [visible, message]);

  if (!visible) return null;

  const icon =
    type === 'success'
      ? 'checkmark-circle'
      : type === 'error'
      ? 'alert-circle'
      : 'information-circle';
  const accentColor =
    type === 'success'
      ? t.colors.success
      : type === 'error'
      ? t.colors.danger
      : t.colors.primary;

  return (
    <Animated.View
      style={[
        styles.toast,
        {
          opacity,
          transform: [{ translateY }],
          borderLeftColor: accentColor,
        },
      ]}
    >
      <Ionicons name={icon} size={20} color={accentColor} />
      <Text style={styles.text}>{message}</Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    bottom: 100,
    left: t.spacing.xl,
    right: t.spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    padding: t.spacing.lg,
    backgroundColor: t.colors.dark,
    borderLeftWidth: 4,
    borderRadius: t.radius.button,
    ...t.shadows.xl,
  },
  text: {
    color: t.colors.white,
    fontSize: 14,
    fontFamily: t.typography.bodyMedium,
    fontWeight: '500',
    flex: 1,
  },
});

export default Toast;
