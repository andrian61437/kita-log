import React, { createContext, useState, useEffect, useContext, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  addDoc,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth, authAPI, db } from '../../firebase';
import { DEMO_ACCOUNT, getSampleInventory, getSampleTransactions } from '../utils/sampleData';
import { clearOfflineCacheAndQueue } from '../services/syncService';
import { getAppFunctions } from '../services/geminiService';
import {
  createSubscriptionReceipt,
  evaluateAiQuota,
  evaluateBusinessQuota,
  getYearMonthKey,
} from '../utils/subscriptionUtils';
import { useLoading } from './LoadingContext';

const AuthContext = createContext({});
export const useAuth = () => useContext(AuthContext);

const ACTIVE_BUSINESS_KEY = '@kita_log_active_business';
const DEMO_UNLOCK_PREFIX = '@kita_log_spark_demo_unlocked_';
const SUBSCRIPTION_META_PREFIX = '@kita_log_subscription_meta_';
const AI_USAGE_PREFIX = '@kita_log_ai_usage_';

const DEFAULT_SETTINGS = {
  currency_symbol: '₱',
  date_format: 'MM/DD/YYYY',
  notifications_enabled: false,
  notification_token: null,
  avatar_color: '#2563EB',
  business_limit_unlocked: false,
};

const seedBusinessData = async (businessId, businessType) => {
  try {
    const inventoryItems = getSampleInventory(businessType);
    const transactions = getSampleTransactions(businessId);
    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();
    for (const item of inventoryItems) {
      const ref = doc(collection(db, 'inventory'));
      batch.set(ref, { ...item, business_id: businessId, created_at: nowIso });
    }
    for (const tx of transactions) {
      const ref = doc(collection(db, 'transactions'));
      batch.set(ref, tx);
    }
    await batch.commit();
  } catch (e) {
    console.warn('Seeding error (business still created):', e);
  }
};

export const AuthProvider = ({ children }) => {
  const { showLoading, hideLoading } = useLoading();
  const [user, setUser] = useState(null);
  const [businesses, setBusinesses] = useState([]);
  const [activeBusinessId, setActiveBusinessId] = useState(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [unlocked, setUnlocked] = useState(false);
  const [subscriptionMeta, setSubscriptionMeta] = useState(null);
  const [aiUsageRecord, setAiUsageRecord] = useState(null);
  const [showAddBusinessModal, setShowAddBusinessModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [inventoryVersion, setInventoryVersion] = useState(0);

  const bumpInventoryVersion = useCallback(() => {
    setInventoryVersion((v) => v + 1);
  }, []);

  const fetchBusinesses = useCallback(async (uid) => {
    const q = query(collection(db, 'businesses'), where('owner_uid', '==', uid));
    const snap = await getDocs(q);
    const bizList = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    setBusinesses(bizList);
    return bizList;
  }, []);

  const loadLocalPlanState = useCallback(async (uid, isUnlocked) => {
    try {
      const [rawMeta, rawAi] = await Promise.all([
        AsyncStorage.getItem(SUBSCRIPTION_META_PREFIX + uid).catch(() => null),
        AsyncStorage.getItem(AI_USAGE_PREFIX + uid).catch(() => null),
      ]);
      if (rawAi) {
        try {
          setAiUsageRecord(JSON.parse(rawAi));
        } catch {
          setAiUsageRecord(null);
        }
      } else {
        setAiUsageRecord(null);
      }

      if (isUnlocked) {
        if (rawMeta) {
          try {
            setSubscriptionMeta(JSON.parse(rawMeta));
            return;
          } catch {}
        }
        setSubscriptionMeta(createSubscriptionReceipt({ provider: 'GCash' }));
      } else {
        setSubscriptionMeta(null);
      }
    } catch {
      setSubscriptionMeta(isUnlocked ? createSubscriptionReceipt({ provider: 'GCash' }) : null);
    }
  }, []);

  const fetchSettings = useCallback(async (uid) => {
    try {
      const settingsDoc = await getDoc(doc(db, 'user_settings', uid));
      const localDemo = await AsyncStorage.getItem(DEMO_UNLOCK_PREFIX + uid).catch(() => null);
      if (settingsDoc.exists()) {
        const data = settingsDoc.data();
        const isUnlocked = Boolean(data.business_limit_unlocked) || localDemo === 'true';
        const merged = { ...DEFAULT_SETTINGS, ...data, business_limit_unlocked: isUnlocked };
        setSettings(merged);
        setUnlocked(isUnlocked);
        await loadLocalPlanState(uid, isUnlocked);
        return merged;
      }
      if (localDemo === 'true') {
        const demoSettings = { ...DEFAULT_SETTINGS, business_limit_unlocked: true };
        setSettings(demoSettings);
        setUnlocked(true);
        await loadLocalPlanState(uid, true);
        return demoSettings;
      }
    } catch (e) {
      console.warn('Could not fetch user settings:', e?.message);
    }
    setSettings(DEFAULT_SETTINGS);
    setUnlocked(false);
    await loadLocalPlanState(uid, false);
    return DEFAULT_SETTINGS;
  }, [loadLocalPlanState]);

  const loadActiveBusiness = useCallback(
    async (uid) => {
      const bizList = await fetchBusinesses(uid);
      if (bizList.length === 0) {
        setActiveBusinessId(null);
        setShowAddBusinessModal(false);
        return;
      }
      setShowAddBusinessModal(false);
      let storedId = null;
      try {
        storedId = await AsyncStorage.getItem(ACTIVE_BUSINESS_KEY);
      } catch {}
      const found = bizList.find((b) => b.id === storedId);
      const activeId = found ? found.id : bizList[0].id;
      setActiveBusinessId(activeId);
      if (!found) {
        await AsyncStorage.setItem(ACTIVE_BUSINESS_KEY, activeId).catch(() => {});
      }
    },
    [fetchBusinesses]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        const baseUser = { uid: firebaseUser.uid, email: firebaseUser.email };
        setUser(baseUser);
        try {
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            setUser({ ...baseUser, ...userDoc.data() });
          }
        } catch (e) {
          console.warn('Could not fetch user doc:', e?.message);
        }
        await Promise.all([
          loadActiveBusiness(firebaseUser.uid),
          fetchSettings(firebaseUser.uid),
        ]);
      } else {
        setUser(null);
        setBusinesses([]);
        setActiveBusinessId(null);
        setSettings(DEFAULT_SETTINGS);
        setUnlocked(false);
        setSubscriptionMeta(null);
        setAiUsageRecord(null);
        setShowAddBusinessModal(false);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, [fetchSettings, loadActiveBusiness]);

  const register = async (email, password, username, companyName, businessType) => {
    showLoading('Creating your account...');
    try {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      const uid = credential.user.uid;
      const nowIso = new Date().toISOString();
      const trimmedCompany = (companyName || '').trim();
      const userProfile = {
        username,
        email,
        company_name: trimmedCompany,
        created_at: nowIso,
      };
      await setDoc(doc(db, 'users', uid), userProfile);
      setUser({ uid, ...userProfile });

      // Create the user's initial business from registration form inputs
      const initialBizName = trimmedCompany || `${username}'s Business`;
      const initialBizType = businessType || 'Sari-sari Store';
      const bizDoc = await addDoc(collection(db, 'businesses'), {
        business_name: initialBizName,
        business_type: initialBizType,
        owner_uid: uid,
        currency_symbol: DEFAULT_SETTINGS.currency_symbol,
        date_format: DEFAULT_SETTINGS.date_format,
        created_at: nowIso,
      });
      await fetchBusinesses(uid);
      setActiveBusinessId(bizDoc.id);
      await AsyncStorage.setItem(ACTIVE_BUSINESS_KEY, bizDoc.id).catch(() => {});
      setShowAddBusinessModal(false);
    } catch (e) {
      console.error('Register error:', e);
      throw e;
    } finally {
      hideLoading();
    }
  };

  const login = async (email, password, remember = true) => {
    showLoading('Signing you in...');
    try {
      await authAPI.setWebRememberMe(remember);
      await signInWithEmailAndPassword(auth, email, password);
    } catch (e) {
      console.error('Login error:', e);
      throw e;
    } finally {
      hideLoading();
    }
  };

  const loginDemo = async () => {
    showLoading('Opening Demo Account...');
    try {
      await authAPI.setWebRememberMe(true);
      let credential;
      let createdFresh = false;
      try {
        credential = await signInWithEmailAndPassword(
          auth,
          DEMO_ACCOUNT.email,
          DEMO_ACCOUNT.password
        );
      } catch (signInErr) {
        if (
          signInErr?.code === 'auth/user-not-found' ||
          signInErr?.code === 'auth/invalid-credential'
        ) {
          credential = await createUserWithEmailAndPassword(
            auth,
            DEMO_ACCOUNT.email,
            DEMO_ACCOUNT.password
          );
          createdFresh = true;
        } else {
          throw signInErr;
        }
      }

      const uid = credential.user.uid;
      const nowIso = new Date().toISOString();
      if (createdFresh) {
        const userProfile = {
          username: DEMO_ACCOUNT.username,
          email: DEMO_ACCOUNT.email,
          company_name: DEMO_ACCOUNT.companyName,
          created_at: nowIso,
        };
        await setDoc(doc(db, 'users', uid), userProfile);
        setUser({ uid, ...userProfile });
      }

      const existingBiz = await fetchBusinesses(uid);
      if (existingBiz.length === 0) {
        const bizDoc = await addDoc(collection(db, 'businesses'), {
          business_name: DEMO_ACCOUNT.companyName,
          business_type: DEMO_ACCOUNT.businessType,
          owner_uid: uid,
          currency_symbol: DEFAULT_SETTINGS.currency_symbol,
          date_format: DEFAULT_SETTINGS.date_format,
          created_at: nowIso,
        });
        await seedBusinessData(bizDoc.id, DEMO_ACCOUNT.businessType);
        await fetchBusinesses(uid);
        setActiveBusinessId(bizDoc.id);
        await AsyncStorage.setItem(ACTIVE_BUSINESS_KEY, bizDoc.id).catch(() => {});
      }
      setShowAddBusinessModal(false);
    } catch (e) {
      console.error('Demo login error:', e);
      throw e;
    } finally {
      hideLoading();
    }
  };

  const logout = async () => {
    showLoading('Logging out...');
    try {
      await clearOfflineCacheAndQueue();
      await AsyncStorage.removeItem(ACTIVE_BUSINESS_KEY).catch(() => {});
      await signOut(auth);
      setUser(null);
      setBusinesses([]);
      setActiveBusinessId(null);
      setSettings(DEFAULT_SETTINGS);
      setUnlocked(false);
      setShowAddBusinessModal(false);
    } catch (e) {
      console.error('Logout error:', e);
    } finally {
      hideLoading();
    }
  };

  const updateUserProfile = async ({ username, company_name }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Not authenticated');
    const payload = {
      username: username.trim(),
      company_name: (company_name || '').trim(),
      updated_at: new Date().toISOString(),
    };
    await updateDoc(doc(db, 'users', currentUser.uid), payload);
    setUser((prev) => ({ ...(prev || {}), ...payload }));
  };

  const updateSettings = async (partial) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Not authenticated');
    // Strip privileged fields from client-side settings updates
    const { business_limit_unlocked, ...safePartial } = partial || {};
    const payload = {
      ...safePartial,
      updated_at: new Date().toISOString(),
    };
    await setDoc(doc(db, 'user_settings', currentUser.uid), payload, { merge: true });
    setSettings((prev) => ({ ...prev, ...safePartial }));

    // Sync currency_symbol & date_format onto the active business if applicable
    if (
      activeBusinessId &&
      (safePartial.currency_symbol !== undefined || safePartial.date_format !== undefined)
    ) {
      const bizUpdates = { updated_at: payload.updated_at };
      if (safePartial.currency_symbol !== undefined) {
        bizUpdates.currency_symbol = safePartial.currency_symbol;
      }
      if (safePartial.date_format !== undefined) {
        bizUpdates.date_format = safePartial.date_format;
      }
      await updateDoc(doc(db, 'businesses', activeBusinessId), bizUpdates).catch(() => {});
      setBusinesses((prev) =>
        prev.map((b) => (b.id === activeBusinessId ? { ...b, ...bizUpdates } : b))
      );
    }
  };

  const addBusiness = async (businessName, businessType) => {
    const currentUser = auth.currentUser;
    if (!currentUser) return { error: 'no_user' };
    const uid = currentUser.uid;
    showLoading('Creating your new business...');
    try {
      const currentSettings = await fetchSettings(uid);
      const isUnlocked = Boolean(currentSettings.business_limit_unlocked);
      const currentBizList = await fetchBusinesses(uid);
      if (!isUnlocked && currentBizList.length >= 2) {
        return { error: 'limit_reached' };
      }

      const newBiz = {
        business_name: businessName,
        business_type: businessType,
        owner_uid: uid,
        currency_symbol: currentSettings.currency_symbol || '₱',
        date_format: currentSettings.date_format || 'MM/DD/YYYY',
        created_at: new Date().toISOString(),
      };
      const docRef = await addDoc(collection(db, 'businesses'), newBiz);
      const businessId = docRef.id;

      await fetchBusinesses(uid);
      setActiveBusinessId(businessId);
      await AsyncStorage.setItem(ACTIVE_BUSINESS_KEY, businessId).catch(() => {});
      setShowAddBusinessModal(false);
      return { success: true, businessId };
    } catch (e) {
      console.error('Add business error:', e);
      return { error: 'add_failed', message: e.message };
    } finally {
      hideLoading();
    }
  };

  const deleteBusiness = async (businessId) => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    const uid = currentUser.uid;
    showLoading('Deleting business...');
    try {
      let deletedViaFunction = false;
      try {
        const fn = httpsCallable(getAppFunctions(), 'deleteBusinessCascade');
        await fn({ businessId });
        deletedViaFunction = true;
      } catch {
        // Fallback when Cloud Functions are not deployed: delete child documents FIRST
        // while businesses/{businessId} still exists so security rule ownership checks pass.
      }

      if (!deletedViaFunction) {
        const collectionsToDelete = ['inventory', 'transactions', 'budgets', 'recurring_transactions'];
        for (const col of collectionsToDelete) {
          const q = query(collection(db, col), where('business_id', '==', businessId));
          const snap = await getDocs(q);
          for (let i = 0; i < snap.docs.length; i += 450) {
            const batch = writeBatch(db);
            snap.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        }
        await deleteDoc(doc(db, 'businesses', businessId));
      }

      const updatedBiz = await fetchBusinesses(uid);
      if (updatedBiz.length === 0) {
        setActiveBusinessId(null);
        await AsyncStorage.removeItem(ACTIVE_BUSINESS_KEY).catch(() => {});
        setShowAddBusinessModal(false);
      } else if (activeBusinessId === businessId) {
        const newActiveId = updatedBiz[0].id;
        setActiveBusinessId(newActiveId);
        await AsyncStorage.setItem(ACTIVE_BUSINESS_KEY, newActiveId).catch(() => {});
      }
    } catch (e) {
      console.error('Delete business error:', e);
    } finally {
      hideLoading();
    }
  };

  const unlockUnlimited = async (optionsOrRef = null) => {
    const currentUser = auth.currentUser;
    if (!currentUser) return null;

    const opts =
      optionsOrRef && typeof optionsOrRef === 'object'
        ? optionsOrRef
        : { provider: 'GCash', mobile: '09171234567', paymentReference: optionsOrRef };

    const receipt = createSubscriptionReceipt({
      provider: opts.provider || 'GCash',
      mobile: opts.mobile || '09171234567',
      reference: opts.paymentReference || null,
    });

    showLoading(`Processing ${receipt.provider} payment...`);
    try {
      await AsyncStorage.setItem(
        SUBSCRIPTION_META_PREFIX + currentUser.uid,
        JSON.stringify(receipt)
      ).catch(() => {});
      await AsyncStorage.setItem(DEMO_UNLOCK_PREFIX + currentUser.uid, 'true').catch(() => {});

      try {
        const fn = httpsCallable(getAppFunctions(), 'updateSubscriptionPlan');
        await fn({
          action: 'unlock',
          provider: receipt.provider,
          paymentReference: receipt.reference,
        });
      } catch {
        // Spark Plan Demo fallback already persisted above
      }

      setUnlocked(true);
      setSubscriptionMeta(receipt);
      setSettings((prev) => ({ ...prev, business_limit_unlocked: true }));
      return receipt;
    } finally {
      hideLoading();
    }
  };

  const cancelPlan = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    showLoading('Cancelling Pro plan...');
    try {
      await AsyncStorage.removeItem(DEMO_UNLOCK_PREFIX + currentUser.uid).catch(() => {});
      await AsyncStorage.removeItem(SUBSCRIPTION_META_PREFIX + currentUser.uid).catch(() => {});
      try {
        const fn = httpsCallable(getAppFunctions(), 'updateSubscriptionPlan');
        await fn({ action: 'cancel' });
      } catch {
        // Spark Plan Demo fallback already cleared above
      }
      setUnlocked(false);
      setSubscriptionMeta(null);
      setSettings((prev) => ({ ...prev, business_limit_unlocked: false }));
    } finally {
      hideLoading();
    }
  };

  const consumeAiQuota = useCallback(async () => {
    const current = evaluateAiQuota({ unlocked, usageRecord: aiUsageRecord });
    if (!current.allowed) {
      return current;
    }
    const nextRecord = {
      month: getYearMonthKey(),
      count: current.used + 1,
    };
    setAiUsageRecord(nextRecord);
    const uid = auth.currentUser?.uid || user?.uid;
    if (uid) {
      await AsyncStorage.setItem(AI_USAGE_PREFIX + uid, JSON.stringify(nextRecord)).catch(
        () => {}
      );
    }
    return evaluateAiQuota({ unlocked, usageRecord: nextRecord });
  }, [unlocked, aiUsageRecord, user]);

  const openAddBusinessModal = () => setShowAddBusinessModal(true);
  const closeAddBusinessModal = () => setShowAddBusinessModal(false);

  const switchBusiness = async (businessId) => {
    setActiveBusinessId(businessId);
    await AsyncStorage.setItem(ACTIVE_BUSINESS_KEY, businessId).catch(() => {});
  };

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId) || null;
  const aiQuota = evaluateAiQuota({ unlocked, usageRecord: aiUsageRecord });
  const businessQuota = evaluateBusinessQuota({ unlocked, currentCount: businesses.length });

  const value = {
    user,
    businesses,
    activeBusiness,
    activeBusinessId,
    settings,
    unlocked,
    subscriptionMeta,
    aiQuota,
    businessQuota,
    consumeAiQuota,
    showAddBusinessModal,
    loading,
    inventoryVersion,
    bumpInventoryVersion,
    register,
    login,
    loginDemo,
    logout,
    updateUserProfile,
    updateSettings,
    addBusiness,
    deleteBusiness,
    unlockUnlimited,
    cancelPlan,
    openAddBusinessModal,
    closeAddBusinessModal,
    switchBusiness,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
