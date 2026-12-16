import { t } from './designSystem';

export const Colors = {
  light: {
    background: t.colors.background,
    cardBackground: t.colors.surface,
    primaryText: t.colors.dark,
    secondaryText: t.colors.medium,
    primary: t.colors.primary,
    primaryGradient: [t.colors.primary, t.colors.primaryDark],
    accent: t.colors.secondary,
    success: t.colors.success,
    successLight: t.colors.successLight,
    danger: t.colors.danger,
    dangerLight: t.colors.dangerLight,
    warning: t.colors.warning,
    warningLight: t.colors.warningLight,
    border: t.colors.border,
    white: t.colors.white,
    inputBackground: t.colors.background,
    inputBorder: t.colors.border,
    placeholder: t.colors.medium,
    iconBackground: t.colors.primaryLight,
    fabShadow: 'rgba(37,99,235,0.35)',
    navBackground: t.colors.surface,
    navBorder: t.colors.border,
    activeNavBg: t.colors.primaryLight,
    skeletonBase: '#F1F5F9',
    skeletonHighlight: '#E2E8F0',
    overlay: t.colors.overlay,
  },
};

export const theme = Colors.light;

export const Typography = {
  heading: { fontFamily: 'SpaceGrotesk-Bold', fontWeight: '900' },
  dataValue: { fontFamily: 'SpaceGrotesk-Bold', fontWeight: '800' },
  label: { fontFamily: 'Inter-Bold', fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  body: { fontFamily: 'Inter-Regular', fontWeight: '500' },
  bodyBold: { fontFamily: 'Inter-SemiBold', fontWeight: '600' },
};

export const Spacing = {
  xxs: 2,
  ...t.spacing,
};

export const BorderRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  card: 16,
  badge: 999,
  full: 9999,
};

export const TouchTargets = {
  minimum: 44,
};

export const Shadows = t.shadows;
