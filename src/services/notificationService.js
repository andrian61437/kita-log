import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import appConfig from '../../app.json';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const NOTIFICATION_TOKEN_KEY = '@kita_log_notification_token';
const NOTIFICATIONS_ENABLED_KEY = '@kita_log_notifications_enabled';
const EAS_PROJECT_ID = appConfig?.expo?.extra?.eas?.projectId;

export async function isNotificationsEnabled() {
  const value = await AsyncStorage.getItem(NOTIFICATIONS_ENABLED_KEY);
  return value === 'true';
}

export async function setNotificationsEnabled(enabled) {
  await AsyncStorage.setItem(NOTIFICATIONS_ENABLED_KEY, enabled ? 'true' : 'false');
}

export async function registerForPushNotificationsAsync() {
  if (Platform.OS === 'web') return null;
  if (!(await isNotificationsEnabled())) return null;

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    console.warn('Push notification permission was not granted.');
    return null;
  }

  try {
    const tokenResponse = EAS_PROJECT_ID
      ? await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID })
      : await Notifications.getExpoPushTokenAsync();
    const token = tokenResponse?.data || null;
    if (token) {
      await AsyncStorage.setItem(NOTIFICATION_TOKEN_KEY, token);
    }
    return token;
  } catch (e) {
    console.warn('Could not retrieve Expo push token:', e?.message);
    return null;
  }
}

export async function getStoredNotificationToken() {
  return AsyncStorage.getItem(NOTIFICATION_TOKEN_KEY);
}

export async function cancelScheduledNotifications() {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export async function scheduleDailySummaryNotification(hour = 20, minute = 0) {
  if (Platform.OS === 'web') return;
  if (!(await isNotificationsEnabled())) return;
  await Notifications.cancelAllScheduledNotificationsAsync();

  const dailyType = Notifications.SchedulableTriggerInputTypes?.DAILY;
  const trigger = dailyType
    ? { type: dailyType, hour, minute }
    : { hour, minute, repeats: true };

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'KITA-LOG Daily Summary',
      body: 'Your daily business summary is ready. Tap to view.',
      data: { screen: 'Dashboard' },
    },
    trigger,
  });
}

export async function sendLocalNotification(title, body, data = {}) {
  if (Platform.OS === 'web') return;
  if (!(await isNotificationsEnabled())) return;
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data },
    trigger: null,
  });
}
