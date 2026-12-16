import { Platform } from 'react-native';
import { initializeApp, getApps, getApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || process.env.FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || process.env.FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_WEB_APP_ID || process.env.EXPO_PUBLIC_FIREBASE_APP_ID || process.env.FIREBASE_APP_ID,
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function initAuth(firebaseApp) {
  if (Platform.OS !== 'web' && typeof FirebaseAuth.getReactNativePersistence === 'function') {
    try {
      return FirebaseAuth.initializeAuth(firebaseApp, {
        persistence: FirebaseAuth.getReactNativePersistence(AsyncStorage),
      });
    } catch {
      return FirebaseAuth.getAuth(firebaseApp);
    }
  }
  return FirebaseAuth.getAuth(firebaseApp);
}

export const auth = initAuth(app);
export const db = getFirestore(app);

export const authAPI = {
  sendPasswordReset: (email) => FirebaseAuth.sendPasswordResetEmail(auth, email),
  setWebRememberMe: async (remember) => {
    if (Platform.OS === 'web' && typeof FirebaseAuth.setPersistence === 'function') {
      const mode = remember
        ? FirebaseAuth.browserLocalPersistence
        : FirebaseAuth.browserSessionPersistence;
      if (mode) {
        await FirebaseAuth.setPersistence(auth, mode);
      }
    }
  },
};
