import 'react-native-gesture-handler';
import React, { useEffect, useMemo } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { ActivityIndicator, View, Text, StyleSheet, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  SpaceGrotesk_400Regular,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import {
  Inter_300Light,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { ThemeProvider } from './src/context/ThemeContext';
import { LoadingProvider } from './src/context/LoadingContext';
import { OfflineProvider } from './src/context/OfflineContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import AuthNavigator from './src/navigation/AuthNavigator';
import MainNavigator from './src/navigation/MainNavigator';
import OfflineBanner from './src/components/OfflineBanner';

const AUTH_LINKING = {
  prefixes: ['https://kita-log.web.app', 'https://kita-log.firebaseapp.com'],
  config: {
    initialRouteName: 'Login',
    screens: {
      Login: 'login',
      Register: 'register',
    },
  },
};

const MAIN_LINKING = {
  prefixes: ['https://kita-log.web.app', 'https://kita-log.firebaseapp.com'],
  config: {
    initialRouteName: 'HomeTabs',
    screens: {
      HomeTabs: '',
      Profile: 'profile',
      PersonalInfo: 'profile/customize',
      Security: 'profile/security',
      Preferences: 'profile/preferences',
      Subscription: 'profile/plan',
      Reports: 'reports',
      Backup: 'backup',
      Recurring: 'recurring',
      Utang: 'utang',
      Notifications: 'notifications',
      Chatbot: 'ai',
      Search: 'search',
      AddBusiness: 'add-business',
    },
  },
};

const Root = () => {
  const { user, loading } = useAuth();
  const [fontsLoaded, fontError] = useFonts({
    'SpaceGrotesk-Regular': SpaceGrotesk_400Regular,
    'SpaceGrotesk-Bold': SpaceGrotesk_700Bold,
    'Inter-Light': Inter_300Light,
    'Inter-Regular': Inter_400Regular,
    'Inter-Medium': Inter_500Medium,
    'Inter-SemiBold': Inter_600SemiBold,
    'Inter-Bold': Inter_700Bold,
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || loading) return;
    const path = window.location.pathname || '/';
    if (user && (path === '/login' || path === '/register')) {
      window.history.replaceState(null, '', '/');
    } else if (!user && path !== '/' && path !== '/login' && path !== '/register') {
      window.history.replaceState(null, '', '/login');
    }
  }, [user, loading]);

  const linking = useMemo(() => (user ? MAIN_LINKING : AUTH_LINKING), [user]);

  if (loading || (!fontsLoaded && !fontError)) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    );
  }

  return (
    <NavigationContainer key={user ? 'main-nav' : 'auth-nav'} linking={linking}>
      <View style={styles.navRoot}>
        <OfflineBanner />
        <View style={styles.navBody}>
          {user ? <MainNavigator /> : <AuthNavigator />}
        </View>
      </View>
    </NavigationContainer>
  );
};

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <View style={styles.loading}>
          <Text style={styles.errorTitle}>Something went wrong</Text>
          <Text style={styles.errorBody}>
            {String(this.state.error?.message || this.state.error)}
          </Text>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <GestureHandlerRootView style={styles.gestureRoot}>
      <AppErrorBoundary>
        <SafeAreaProvider>
          <ThemeProvider>
            <LoadingProvider>
              <OfflineProvider>
                <AuthProvider>
                  <Root />
                </AuthProvider>
              </OfflineProvider>
            </LoadingProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </AppErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  gestureRoot: {
    flex: 1,
  },
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#F8FAFC',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 8,
  },
  errorBody: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  navRoot: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  navBody: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
});
