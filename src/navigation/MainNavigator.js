import React, { useState, useEffect } from 'react';
import { View, StyleSheet, BackHandler, Platform } from 'react-native';
import { createStackNavigator } from '@react-navigation/stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HeaderBar from '../components/HeaderBar';
import BottomNav, { BOTTOM_NAV_BAR_HEIGHT } from '../components/BottomNav';
import DashboardScreen from '../screens/DashboardScreen';
import TransactionsScreen from '../screens/TransactionsScreen';
import InventoryScreen from '../screens/InventoryScreen';
import InsightsScreen from '../screens/InsightsScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import ProfileScreen from '../screens/ProfileScreen';
import PersonalInfoScreen from '../screens/PersonalInfoScreen';
import SecurityScreen from '../screens/SecurityScreen';
import PreferencesScreen from '../screens/PreferencesScreen';
import ReportsScreen from '../screens/ReportsScreen';
import BackupScreen from '../screens/BackupScreen';
import RecurringTransactionsScreen from '../screens/RecurringTransactionsScreen';
import UtangScreen from '../screens/UtangScreen';
import ChatbotScreen from '../screens/ChatbotScreen';
import SearchScreen from '../screens/SearchScreen';
import SubscriptionScreen from '../screens/SubscriptionScreen';
import BusinessSwitcherModal from '../components/BusinessSwitcherModal';
import AddBusinessScreen from '../screens/AddBusinessScreen';
import { useAuth } from '../context/AuthContext';
import { t } from '../styles/designSystem';

const Stack = createStackNavigator();
const VALID_TABS = ['Dashboard', 'Transactions', 'Stock', 'Insights'];
const ACTIVE_TAB_STORAGE_KEY = '@kita_log_active_tab';

function getInitialTab() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const saved = window.sessionStorage?.getItem(ACTIVE_TAB_STORAGE_KEY);
      if (saved && VALID_TABS.includes(saved)) return saved;
    } catch {}
  }
  return 'Dashboard';
}

const HomeTabsShell = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { showAddBusinessModal, closeAddBusinessModal } = useAuth();
  const [activeTab, setActiveTab] = useState(getInitialTab);
  const [businessSwitcherVisible, setBusinessSwitcherVisible] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const bottomInset = Math.max(Number(insets?.bottom) || 0, t.spacing.sm);
  const reservedBottomSpace = BOTTOM_NAV_BAR_HEIGHT + bottomInset;

  const handleTabPress = (tab) => {
    const nextTab = VALID_TABS.includes(tab) ? tab : 'Dashboard';
    setActiveTab(nextTab);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        window.sessionStorage?.setItem(ACTIVE_TAB_STORAGE_KEY, nextTab);
      } catch {}
    }
  };
  const handleTransactionAdded = () => setRefreshKey((prev) => prev + 1);

  useEffect(() => {
    if (showAddBusinessModal) {
      closeAddBusinessModal();
      navigation.navigate('AddBusiness');
    }
  }, [showAddBusinessModal, closeAddBusinessModal, navigation]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeTab !== 'Dashboard') {
        setActiveTab('Dashboard');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab]);

  const renderTabScreen = () => {
    switch (activeTab) {
      case 'Transactions':
        return <TransactionsScreen refreshKey={refreshKey} />;
      case 'Stock':
        return <InventoryScreen />;
      case 'Insights':
        return <InsightsScreen refreshKey={refreshKey} />;
      default:
        return (
          <DashboardScreen
            refreshKey={refreshKey}
            navigation={{ navigate: handleTabPress }}
            onOpenUtang={() => navigation.navigate('Utang')}
          />
        );
    }
  };

  return (
    <View style={styles.container}>
      <HeaderBar
        onProfilePress={() => navigation.navigate('Profile')}
        onBusinessPress={() => setBusinessSwitcherVisible(true)}
        onSearchPress={() => navigation.navigate('Search')}
        onChatPress={() => navigation.navigate('Chatbot')}
        onNotificationsPress={() => navigation.navigate('Notifications')}
      />
      <View style={[styles.content, { paddingBottom: reservedBottomSpace }]}>
        {renderTabScreen()}
      </View>
      <BottomNav
        activeTab={activeTab}
        onTabPress={handleTabPress}
        onTransactionAdded={handleTransactionAdded}
      />
      <BusinessSwitcherModal
        visible={businessSwitcherVisible}
        onClose={() => setBusinessSwitcherVisible(false)}
      />
    </View>
  );
};

const withCloseNav = (Component) => {
  const Wrapped = (props) => (
    <Component {...props} onClose={() => props.navigation.goBack()} />
  );
  return Wrapped;
};

const ProfileRoute = withCloseNav(ProfileScreen);
const PersonalInfoRoute = withCloseNav(PersonalInfoScreen);
const SecurityRoute = withCloseNav(SecurityScreen);
const PreferencesRoute = withCloseNav(PreferencesScreen);
const ReportsRoute = withCloseNav(ReportsScreen);
const BackupRoute = withCloseNav(BackupScreen);
const RecurringRoute = withCloseNav(RecurringTransactionsScreen);
const UtangRoute = withCloseNav(UtangScreen);
const NotificationsRoute = withCloseNav(NotificationsScreen);
const ChatbotRoute = withCloseNav(ChatbotScreen);
const SearchRoute = withCloseNav(SearchScreen);
const SubscriptionRoute = withCloseNav(SubscriptionScreen);
const AddBusinessRoute = withCloseNav(AddBusinessScreen);

const MainNavigator = () => (
  <Stack.Navigator
    screenOptions={{
      headerShown: false,
      cardStyle: { flex: 1, minHeight: 0 },
    }}
  >
    <Stack.Screen name="HomeTabs" component={HomeTabsShell} />
    <Stack.Screen name="Profile" component={ProfileRoute} />
    <Stack.Screen name="PersonalInfo" component={PersonalInfoRoute} />
    <Stack.Screen name="Security" component={SecurityRoute} />
    <Stack.Screen name="Preferences" component={PreferencesRoute} />
    <Stack.Screen name="Reports" component={ReportsRoute} />
    <Stack.Screen name="Backup" component={BackupRoute} />
    <Stack.Screen name="Recurring" component={RecurringRoute} />
    <Stack.Screen name="Utang" component={UtangRoute} />
    <Stack.Screen name="Notifications" component={NotificationsRoute} />
    <Stack.Screen name="Chatbot" component={ChatbotRoute} />
    <Stack.Screen name="Search" component={SearchRoute} />
    <Stack.Screen name="Subscription" component={SubscriptionRoute} />
    <Stack.Screen name="AddBusiness" component={AddBusinessRoute} />
  </Stack.Navigator>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    backgroundColor: t.colors.background,
  },
  content: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
});

export default MainNavigator;
