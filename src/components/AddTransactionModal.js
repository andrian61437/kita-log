import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Modal, TextInput, ScrollView,
  Animated, Dimensions, PanResponder, ActivityIndicator, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../context/AuthContext';
import { addDocument, getDocuments } from '../services/firestoreService';
import { scanReceiptWithAI } from '../services/geminiService';
import { isRetryableNetworkError } from '../services/syncService';
import { t } from '../styles/designSystem';
import { useFormat } from '../utils/format';
import { calculateNextDueDate, getLocalDateString, getLocalTimeString } from '../utils/dateUtils';
import { PAYMENT_METHODS } from '../utils/analyticsUtils';
import DatePickerModal from './DatePickerModal';
import CameraBarcodeModal from './CameraBarcodeModal';
import ReceiptModal from './ReceiptModal';
import UpgradeModal from './UpgradeModal';
import Toast from './Toast';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const HALF_HEIGHT = Math.round(SCREEN_HEIGHT * 0.74);
const FULLSCREEN_HEIGHT = SCREEN_HEIGHT - 24;
const MIN_HEIGHT = 380;
const FULLSCREEN_THRESHOLD = Math.round(SCREEN_HEIGHT * 0.82);
const QUICK_AMOUNTS = [50, 100, 200, 500, 1000];
export const EXPENSE_CATEGORIES = [
  'Supplies',
  'Rent & Utilities',
  'Marketing',
  'Travel',
  'Subscriptions',
  'Other',
];

const PAYMENT_STATUSES = [
  { key: 'paid', label: 'Paid Full' },
  { key: 'unpaid', label: 'Utang (Unpaid)' },
  { key: 'partial', label: 'Partial Pay' },
];

const AddTransactionModal = ({ visible, onClose, onTransactionAdded }) => {
  const { user, activeBusiness, activeBusinessId, bumpInventoryVersion, aiQuota, consumeAiQuota } = useAuth();
  const { formatCurrency } = useFormat();
  const [type, setType] = useState('income');
  const [incomeMode, setIncomeMode] = useState('cart'); // 'cart' | 'quick'
  const [cart, setCart] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [expenseCategory, setExpenseCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paymentStatus, setPaymentStatus] = useState('paid'); // 'paid' | 'unpaid' | 'partial'
  const [partialPaidInput, setPartialPaidInput] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [dueDate, setDueDate] = useState(calculateNextDueDate('weekly', 1, new Date(), false));
  const [datePickerTarget, setDatePickerTarget] = useState(null); // 'tx' | 'due' | null
  const [transactionDate, setTransactionDate] = useState(getLocalDateString());
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeError, setBarcodeError] = useState('');
  const [scannerVisible, setScannerVisible] = useState(false);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [upgradeVisible, setUpgradeVisible] = useState(false);
  const [receiptData, setReceiptData] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '', type: 'success' });

  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const heightAnim = useRef(new Animated.Value(HALF_HEIGHT)).current;
  const heightRef = useRef(HALF_HEIGHT);
  const startHeightRef = useRef(HALF_HEIGHT);

  const showToast = (msg, toastType = 'success') =>
    setToast({ visible: true, message: msg, type: toastType });

  const animateToHeight = (toValue, duration = 200) => {
    Animated.timing(heightAnim, { toValue, duration, useNativeDriver: false }).start(() => {
      heightRef.current = toValue;
    });
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderGrant: () => {
        startHeightRef.current = heightRef.current;
      },
      onPanResponderMove: (_, gestureState) => {
        const newHeight = Math.max(
          MIN_HEIGHT,
          Math.min(FULLSCREEN_HEIGHT, startHeightRef.current - gestureState.dy)
        );
        heightRef.current = newHeight;
        heightAnim.setValue(newHeight);
      },
      onPanResponderRelease: () => {
        const finalHeight = heightRef.current;
        if (finalHeight > FULLSCREEN_THRESHOLD) {
          setIsFullscreen(true);
          animateToHeight(FULLSCREEN_HEIGHT);
        } else {
          setIsFullscreen(false);
          animateToHeight(HALF_HEIGHT);
        }
      },
      onPanResponderTerminate: () => {
        const finalHeight = heightRef.current;
        if (finalHeight > FULLSCREEN_THRESHOLD) {
          setIsFullscreen(true);
          animateToHeight(FULLSCREEN_HEIGHT);
        } else {
          setIsFullscreen(false);
          animateToHeight(HALF_HEIGHT);
        }
      },
    })
  ).current;

  useEffect(() => {
    if (visible) {
      setType('income');
      setIncomeMode('cart');
      setCart([]);
      setAmountInput('');
      setDescription('');
      setExpenseCategory(EXPENSE_CATEGORIES[0]);
      setPaymentMethod('Cash');
      setPaymentStatus('paid');
      setPartialPaidInput('');
      setCustomerName('');
      setCustomerPhone('');
      setTransactionDate(getLocalDateString());
      setDueDate(calculateNextDueDate('weekly', 1, new Date(), false));
      setBarcodeInput('');
      setBarcodeError('');
      setIsFullscreen(false);
      setSaving(false);
      heightRef.current = HALF_HEIGHT;
      heightAnim.setValue(HALF_HEIGHT);
      slideAnim.setValue(SCREEN_HEIGHT);
      overlayOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(slideAnim, { toValue: 0, duration: 250, useNativeDriver: true }),
        Animated.timing(overlayOpacity, { toValue: 1, duration: 250, useNativeDriver: true }),
      ]).start();
      fetchInventory();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, { toValue: SCREEN_HEIGHT, duration: 250, useNativeDriver: true }),
        Animated.timing(overlayOpacity, { toValue: 0, duration: 250, useNativeDriver: true }),
      ]).start();
    }
  }, [visible]);

  const fetchInventory = async () => {
    if (!user || !activeBusinessId) return;
    const items = await getDocuments('inventory', [
      { field: 'business_id', operator: '==', value: activeBusinessId },
    ]);
    setInventory(items.filter((i) => Number(i.current_stock) > 0));
  };

  const handleBarcodeLookup = (rawCode) => {
    const code = (rawCode ?? barcodeInput).trim();
    if (!code) {
      setBarcodeError('Enter a barcode');
      return;
    }
    const item = inventory.find((i) => i.barcode === code);
    if (item) {
      setBarcodeError('');
      addToCart(item);
      setBarcodeInput('');
      showToast(`${item.item_name} added to cart`, 'success');
    } else {
      setBarcodeError(`No in-stock item matches barcode "${code}"`);
    }
  };

  const handleReceiptPhotoScan = async (useCamera = false) => {
    if (!aiQuota?.allowed) {
      setUpgradeVisible(true);
      return;
    }
    try {
      let pickerResult;
      if (useCamera && Platform.OS !== 'web') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showToast('Camera permission denied', 'error');
          return;
        }
        pickerResult = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          base64: true,
          quality: 0.6,
        });
      } else {
        pickerResult = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          base64: true,
          quality: 0.6,
        });
      }

      if (pickerResult.canceled || !pickerResult.assets?.[0]?.base64) return;
      const asset = pickerResult.assets[0];

      setScanningReceipt(true);
      const scanned = await scanReceiptWithAI({
        base64Image: asset.base64,
        mimeType: asset.mimeType || 'image/jpeg',
        businessId: activeBusinessId,
      });
      await consumeAiQuota?.();

      if (scanned.type === 'sale') {
        setType('income');
        setIncomeMode('quick');
        if (scanned.is_utang) {
          setPaymentStatus('unpaid');
          if (scanned.customer_name) setCustomerName(scanned.customer_name);
        } else {
          setPaymentStatus('paid');
        }
      } else {
        setType('expense');
        if (EXPENSE_CATEGORIES.includes(scanned.category_id)) {
          setExpenseCategory(scanned.category_id);
        }
      }

      if (scanned.amount > 0) setAmountInput(String(scanned.amount));
      if (scanned.description) setDescription(scanned.description);
      if (scanned.date) setTransactionDate(scanned.date);
      if (PAYMENT_METHODS.includes(scanned.payment_method)) {
        setPaymentMethod(scanned.payment_method);
      }
      showToast('AI extracted receipt details — review & tap Save!', 'success');
    } catch (e) {
      console.warn('AI Receipt scan error:', e?.message);
      showToast(
        e?.message || 'AI receipt scan unavailable — restart Expo (npx expo start -c)',
        'error'
      );
    } finally {
      setScanningReceipt(false);
    }
  };

  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.item.id === item.id);
      if (existing) {
        if (existing.quantity >= item.current_stock) return prev;
        return prev.map((c) =>
          c.item.id === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { item, quantity: 1 }];
    });
  };

  const updateQuantity = (itemId, delta) => {
    setCart((prev) =>
      prev.map((c) => {
        if (c.item.id !== itemId) return c;
        const newQty = c.quantity + delta;
        if (newQty < 1 || newQty > c.item.current_stock) return c;
        return { ...c, quantity: newQty };
      })
    );
  };

  const removeFromCart = (itemId) => setCart((prev) => prev.filter((c) => c.item.id !== itemId));

  const cartTotal = cart.reduce((sum, c) => sum + Number(c.item.selling_price) * c.quantity, 0);
  const cartCostTotal = cart.reduce(
    (sum, c) => sum + (Number(c.item.cost_price) || 0) * c.quantity,
    0
  );
  const manualAmount = parseFloat(amountInput) || 0;
  const displayAmount = type === 'income' && incomeMode === 'cart' ? cartTotal : manualAmount;

  const buildSaleUtangFields = (totalSaleAmount, nowIso) => {
    if (paymentStatus === 'paid') {
      return {
        valid: true,
        fields: {
          payment_method: paymentMethod,
          payment_status: 'paid',
          is_utang: false,
          amount_paid: totalSaleAmount,
          balance_due: 0,
          payment_history: [
            {
              amount: totalSaleAmount,
              method: paymentMethod,
              date: transactionDate,
              timestamp: nowIso,
            },
          ],
        },
      };
    }

    if (!customerName.trim()) {
      return { valid: false, error: 'Enter customer name for Lista / Utang' };
    }

    let paidNow = 0;
    if (paymentStatus === 'partial') {
      paidNow = parseFloat(partialPaidInput);
      if (Number.isNaN(paidNow) || paidNow <= 0 || paidNow >= totalSaleAmount) {
        return {
          valid: false,
          error: 'Partial payment must be greater than 0 and less than the total',
        };
      }
    }

    const balanceDue = Math.max(0, Math.round((totalSaleAmount - paidNow) * 100) / 100);
    const history =
      paidNow > 0
        ? [
            {
              amount: paidNow,
              method: paymentMethod,
              date: transactionDate,
              timestamp: nowIso,
            },
          ]
        : [];

    return {
      valid: true,
      fields: {
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        is_utang: true,
        amount_paid: paidNow,
        balance_due: balanceDue,
        customer_name: customerName.trim(),
        ...(customerPhone.trim() ? { customer_phone: customerPhone.trim() } : {}),
        ...(dueDate ? { due_date: dueDate } : {}),
        payment_history: history,
      },
    };
  };

  const handleSave = async () => {
    if (!user || !activeBusinessId) {
      showToast('Select or add a business first', 'error');
      return;
    }
    if (saving) return;

    const nowTime = getLocalTimeString();
    const nowIso = new Date().toISOString();

    if (type === 'income' && incomeMode === 'cart') {
      if (cart.length === 0) {
        showToast('Add at least one item to cart (or switch to Quick Sale)', 'error');
        return;
      }

      const utangCheck = buildSaleUtangFields(cartTotal, nowIso);
      if (!utangCheck.valid) {
        showToast(utangCheck.error, 'error');
        return;
      }

      setSaving(true);
      const itemsArray = cart.map((c) => ({
        item_id: c.item.id,
        name: c.item.item_name,
        quantity: c.quantity,
        price: Number(c.item.selling_price) || 0,
        cost_price: Number(c.item.cost_price) || 0,
      }));
      const txData = {
        business_id: activeBusinessId,
        type: 'sale',
        amount: cartTotal,
        total_cost: cartCostTotal,
        description: itemsArray.map((i) => `${i.name} x${i.quantity}`).join(', '),
        date: transactionDate,
        time: nowTime,
        items: itemsArray,
        ...utangCheck.fields,
        created_at: nowIso,
      };

      try {
        const batch = writeBatch(db);
        for (const c of cart) {
          const invRef = doc(db, 'inventory', c.item.id);
          batch.update(invRef, {
            current_stock: Math.max(0, Number(c.item.current_stock) - c.quantity),
            updated_at: nowIso,
          });
        }
        const txRef = doc(collection(db, 'transactions'));
        batch.set(txRef, txData);
        await batch.commit();

        bumpInventoryVersion?.();
        setReceiptData(txData);
        onTransactionAdded?.();
        onClose();
      } catch (e) {
        if (isRetryableNetworkError(e)) {
          await addDocument('transactions', txData).catch(() => {});
          setReceiptData(txData);
          onTransactionAdded?.();
          onClose();
        } else {
          showToast(e?.message || 'Failed to save sale', 'error');
        }
      } finally {
        setSaving(false);
      }
      return;
    }

    // Quick Sale OR Expense
    const amt = parseFloat(amountInput);
    if (Number.isNaN(amt) || amt <= 0) {
      showToast('Enter a valid amount greater than 0', 'error');
      return;
    }
    if (!description.trim()) {
      showToast('Enter a description', 'error');
      return;
    }

    let extraFields = { payment_method: paymentMethod };
    if (type === 'income') {
      const utangCheck = buildSaleUtangFields(amt, nowIso);
      if (!utangCheck.valid) {
        showToast(utangCheck.error, 'error');
        return;
      }
      extraFields = { ...utangCheck.fields, total_cost: 0 };
    } else {
      extraFields = {
        payment_method: paymentMethod,
        category_id: expenseCategory,
      };
    }

    setSaving(true);
    const txData = {
      business_id: activeBusinessId,
      type: type === 'income' ? 'sale' : 'expense',
      amount: amt,
      description: description.trim(),
      date: transactionDate,
      time: nowTime,
      items: [],
      ...extraFields,
      created_at: nowIso,
    };

    try {
      await addDocument('transactions', txData);
      setReceiptData(txData);
      onTransactionAdded?.();
      onClose();
    } catch (e) {
      if (isRetryableNetworkError(e)) {
        setReceiptData(txData);
        onTransactionAdded?.();
        onClose();
      } else {
        showToast(e?.message || 'Save failed', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
        <Animated.View style={[styles.overlay, { opacity: overlayOpacity }]}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
          <Animated.View
            style={[styles.sheet, { height: heightAnim, transform: [{ translateY: slideAnim }] }]}
          >
            <View {...panResponder.panHandlers} style={styles.dragArea}>
              <View style={styles.handlePill} />
              <Text style={styles.dragHint}>Drag up to expand</Text>
            </View>

            <View style={styles.fixedTop}>
              <View style={styles.typeToggle}>
                <TouchableOpacity
                  style={[styles.typeBtn, type === 'income' && styles.typeBtnIncome]}
                  onPress={() => setType('income')}
                >
                  <Ionicons
                    name="arrow-up-circle"
                    size={18}
                    color={type === 'income' ? t.colors.white : t.colors.success}
                  />
                  <Text style={[styles.typeText, type === 'income' && styles.typeTextActive]}>
                    Income
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.typeBtn, type === 'expense' && styles.typeBtnExpense]}
                  onPress={() => setType('expense')}
                >
                  <Ionicons
                    name="arrow-down-circle"
                    size={18}
                    color={type === 'expense' ? t.colors.white : t.colors.danger}
                  />
                  <Text style={[styles.typeText, type === 'expense' && styles.typeTextActive]}>
                    Expense
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.amountHeaderRow}>
                <Text style={styles.amountDisplay}>{formatCurrency(displayAmount)}</Text>
                <View style={styles.aiScanBtns}>
                  <TouchableOpacity
                    style={styles.aiScanChip}
                    onPress={() => handleReceiptPhotoScan(false)}
                    disabled={scanningReceipt}
                  >
                    {scanningReceipt ? (
                      <ActivityIndicator size="small" color={t.colors.primary} />
                    ) : (
                      <>
                        <Ionicons name="sparkles" size={14} color={t.colors.primary} />
                        <Text style={styles.aiScanText}>Scan Receipt</Text>
                      </>
                    )}
                  </TouchableOpacity>
                  {Platform.OS !== 'web' && (
                    <TouchableOpacity
                      style={styles.aiCameraIconBtn}
                      onPress={() => handleReceiptPhotoScan(true)}
                      disabled={scanningReceipt}
                    >
                      <Ionicons name="camera-outline" size={16} color={t.colors.primary} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <View style={styles.metaBarRow}>
                <TouchableOpacity
                  style={styles.dateBtn}
                  onPress={() => setDatePickerTarget('tx')}
                >
                  <Ionicons name="calendar-outline" size={15} color={t.colors.primary} />
                  <Text style={styles.dateBtnText}>{transactionDate}</Text>
                </TouchableOpacity>

                <View style={styles.methodInlineRow}>
                  {PAYMENT_METHODS.map((pm) => (
                    <TouchableOpacity
                      key={pm}
                      style={[
                        styles.pmChip,
                        paymentMethod === pm && styles.pmChipActive,
                      ]}
                      onPress={() => setPaymentMethod(pm)}
                    >
                      <Text
                        style={[
                          styles.pmChipText,
                          paymentMethod === pm && styles.pmChipTextActive,
                        ]}
                      >
                        {pm}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>

            <ScrollView
              style={styles.middleScroll}
              contentContainerStyle={styles.middleScrollContent}
              showsVerticalScrollIndicator
            >
              {type === 'income' && (
                <>
                  <View style={styles.modeSwitchRow}>
                    <TouchableOpacity
                      style={[styles.modeChip, incomeMode === 'cart' && styles.modeChipActive]}
                      onPress={() => setIncomeMode('cart')}
                    >
                      <Text
                        style={[
                          styles.modeChipText,
                          incomeMode === 'cart' && styles.modeChipTextActive,
                        ]}
                      >
                        Inventory Cart
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.modeChip, incomeMode === 'quick' && styles.modeChipActive]}
                      onPress={() => setIncomeMode('quick')}
                    >
                      <Text
                        style={[
                          styles.modeChipText,
                          incomeMode === 'quick' && styles.modeChipTextActive,
                        ]}
                      >
                        Quick / Custom Sale
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Lista / Utang Status Toggle */}
                  <View style={styles.statusSwitchRow}>
                    {PAYMENT_STATUSES.map((st) => (
                      <TouchableOpacity
                        key={st.key}
                        style={[
                          styles.statusChip,
                          paymentStatus === st.key &&
                            (st.key === 'paid'
                              ? styles.statusChipPaid
                              : styles.statusChipUtang),
                        ]}
                        onPress={() => setPaymentStatus(st.key)}
                      >
                        <Text
                          style={[
                            styles.statusChipText,
                            paymentStatus === st.key && styles.statusChipTextActive,
                          ]}
                        >
                          {st.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  {paymentStatus !== 'paid' && (
                    <View style={styles.utangBox}>
                      <Text style={styles.utangBoxTitle}>Lista / Utang Details</Text>
                      <View style={styles.utangRow}>
                        <TextInput
                          style={[styles.input, { flex: 1.2 }]}
                          placeholder="Customer Name *"
                          placeholderTextColor={t.colors.medium}
                          value={customerName}
                          onChangeText={setCustomerName}
                        />
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          placeholder="Phone (optional)"
                          placeholderTextColor={t.colors.medium}
                          keyboardType="phone-pad"
                          value={customerPhone}
                          onChangeText={setCustomerPhone}
                        />
                      </View>
                      {paymentStatus === 'partial' && (
                        <TextInput
                          style={[styles.input, { marginTop: 8 }]}
                          placeholder="Amount Paid Today *"
                          placeholderTextColor={t.colors.medium}
                          keyboardType="decimal-pad"
                          value={partialPaidInput}
                          onChangeText={setPartialPaidInput}
                        />
                      )}
                      <TouchableOpacity
                        style={styles.dueDateBtn}
                        onPress={() => setDatePickerTarget('due')}
                      >
                        <Ionicons name="time-outline" size={15} color={t.colors.secondary} />
                        <Text style={styles.dueDateText}>Due Date: {dueDate}</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              )}

              {type === 'income' && incomeMode === 'cart' ? (
                <>
                  <View style={styles.barcodeRow}>
                    <TextInput
                      style={[styles.barcodeInput, barcodeError ? styles.barcodeInputError : null]}
                      placeholder="Enter or scan barcode..."
                      placeholderTextColor={t.colors.medium}
                      value={barcodeInput}
                      onChangeText={(text) => {
                        setBarcodeInput(text);
                        setBarcodeError('');
                      }}
                      onSubmitEditing={() => handleBarcodeLookup()}
                      returnKeyType="done"
                    />
                    <TouchableOpacity
                      style={styles.barcodeBtn}
                      onPress={() => handleBarcodeLookup()}
                    >
                      <Ionicons name="checkmark" size={20} color={t.colors.white} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.barcodeBtn, { backgroundColor: t.colors.secondary }]}
                      onPress={() => setScannerVisible(true)}
                    >
                      <Ionicons name="scan-outline" size={20} color={t.colors.white} />
                    </TouchableOpacity>
                  </View>
                  {barcodeError ? <Text style={styles.barcodeErrorText}>{barcodeError}</Text> : null}

                  <Text style={styles.sectionLabel}>Select Items</Text>
                  {inventory.length === 0 ? (
                    <Text style={styles.emptyInventoryText}>
                      No in-stock items yet. Add items in Stocks or use Quick / Custom Sale.
                    </Text>
                  ) : isFullscreen ? (
                    <View style={styles.itemGrid}>
                      {inventory.map((item) => (
                        <TouchableOpacity
                          key={item.id}
                          style={styles.itemCardGrid}
                          onPress={() => addToCart(item)}
                          activeOpacity={0.7}
                        >
                          <View style={[styles.itemIcon, { backgroundColor: t.colors.primaryLight }]}>
                            <Ionicons name="cube-outline" size={22} color={t.colors.primary} />
                          </View>
                          <Text style={styles.itemNameGrid} numberOfLines={2}>
                            {item.item_name}
                          </Text>
                          <Text style={styles.itemPrice}>{formatCurrency(item.selling_price)}</Text>
                          <Text style={styles.itemStock}>Stock: {item.current_stock}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.itemScrollContent}
                    >
                      {inventory.map((item) => (
                        <TouchableOpacity
                          key={item.id}
                          style={styles.itemCard}
                          onPress={() => addToCart(item)}
                          activeOpacity={0.7}
                        >
                          <View style={[styles.itemIcon, { backgroundColor: t.colors.primaryLight }]}>
                            <Ionicons name="cube-outline" size={20} color={t.colors.primary} />
                          </View>
                          <Text style={styles.itemName} numberOfLines={1}>
                            {item.item_name}
                          </Text>
                          <Text style={styles.itemPrice}>{formatCurrency(item.selling_price)}</Text>
                          <Text style={styles.itemStock}>Stock: {item.current_stock}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  )}

                  {cart.length > 0 && (
                    <View style={styles.cartContainer}>
                      <View style={styles.cartHeaderLine}>
                        <Text style={styles.sectionLabel}>Cart</Text>
                        <Text style={styles.profitPreview}>
                          Est. Profit: {formatCurrency(cartTotal - cartCostTotal)}
                        </Text>
                      </View>
                      {cart.map((c) => (
                        <View key={c.item.id} style={styles.cartRow}>
                          <View style={styles.cartInfo}>
                            <Text style={styles.cartName} numberOfLines={1}>
                              {c.item.item_name}
                            </Text>
                            <Text style={styles.cartMeta}>
                              {formatCurrency(c.item.selling_price)} each
                            </Text>
                          </View>
                          <View style={styles.qtyControls}>
                            <TouchableOpacity
                              onPress={() => updateQuantity(c.item.id, -1)}
                              style={styles.qtyBtn}
                            >
                              <Ionicons name="remove" size={16} color={t.colors.primary} />
                            </TouchableOpacity>
                            <Text style={styles.qtyText}>{c.quantity}</Text>
                            <TouchableOpacity
                              onPress={() => updateQuantity(c.item.id, 1)}
                              style={styles.qtyBtn}
                            >
                              <Ionicons name="add" size={16} color={t.colors.primary} />
                            </TouchableOpacity>
                          </View>
                          <Text style={styles.cartTotal}>
                            {formatCurrency(c.item.selling_price * c.quantity)}
                          </Text>
                          <TouchableOpacity
                            onPress={() => removeFromCart(c.item.id)}
                            style={styles.removeBtn}
                          >
                            <Ionicons name="trash-outline" size={16} color={t.colors.danger} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              ) : (
                <>
                  {type === 'expense' && (
                    <View style={styles.inputGroup}>
                      <Text style={styles.label}>Category</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View style={styles.categoryRow}>
                          {EXPENSE_CATEGORIES.map((cat) => (
                            <TouchableOpacity
                              key={cat}
                              style={[
                                styles.categoryChip,
                                expenseCategory === cat && styles.categoryChipActive,
                              ]}
                              onPress={() => setExpenseCategory(cat)}
                            >
                              <Text
                                style={[
                                  styles.categoryChipText,
                                  expenseCategory === cat && styles.categoryChipTextActive,
                                ]}
                              >
                                {cat}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </ScrollView>
                    </View>
                  )}

                  <View style={styles.quickAmountRow}>
                    {QUICK_AMOUNTS.map((amt) => (
                      <TouchableOpacity
                        key={amt}
                        style={styles.quickAmountChip}
                        onPress={() => setAmountInput(amt.toString())}
                      >
                        <Text style={styles.quickAmountText}>{formatCurrency(amt)}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.inputGroup}>
                    <Text style={styles.label}>Amount *</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="decimal-pad"
                      value={amountInput}
                      onChangeText={setAmountInput}
                      placeholder="0.00"
                      placeholderTextColor={t.colors.medium}
                    />
                  </View>
                  <View style={styles.inputGroup}>
                    <Text style={styles.label}>Description *</Text>
                    <TextInput
                      style={styles.input}
                      value={description}
                      onChangeText={setDescription}
                      placeholder={
                        type === 'income'
                          ? 'e.g., Service fee / custom order'
                          : 'What was this expense for?'
                      }
                      placeholderTextColor={t.colors.medium}
                    />
                  </View>
                </>
              )}
            </ScrollView>

            <View style={styles.bottomButtons}>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSave}
                disabled={saving}
                activeOpacity={0.8}
              >
                {saving ? (
                  <ActivityIndicator color={t.colors.white} />
                ) : (
                  <Text style={styles.saveText}>
                    {type === 'income' && paymentStatus !== 'paid'
                      ? 'Save to Lista / Utang'
                      : 'Save Transaction'}
                  </Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.7}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
            <Toast
              message={toast.message}
              visible={toast.visible}
              type={toast.type}
              onHide={() => setToast((prev) => ({ ...prev, visible: false }))}
            />
          </Animated.View>
        </Animated.View>
      </Modal>

      <DatePickerModal
        visible={datePickerTarget !== null}
        onClose={() => setDatePickerTarget(null)}
        selectedDate={datePickerTarget === 'due' ? dueDate : transactionDate}
        onSelect={(date) => {
          if (datePickerTarget === 'due') setDueDate(date);
          else setTransactionDate(date);
          setDatePickerTarget(null);
        }}
      />

      <CameraBarcodeModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onScanned={(code) => handleBarcodeLookup(code)}
      />

      <ReceiptModal
        visible={!!receiptData}
        onClose={() => setReceiptData(null)}
        receiptData={receiptData}
        businessInfo={activeBusiness}
      />

      <UpgradeModal
        visible={upgradeVisible}
        reason="You've used all 5 free AI credits this month. Upgrade to KITA-LOG Pro (₱199/mo) for unlimited AI receipt & lista scanning!"
        onClose={() => setUpgradeVisible(false)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: t.colors.overlay },
  sheet: { backgroundColor: t.colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: t.spacing.xl, paddingBottom: 20, overflow: 'hidden' },
  dragArea: { alignItems: 'center', paddingVertical: 8, marginBottom: 2 },
  handlePill: { width: 36, height: 5, borderRadius: 3, backgroundColor: t.colors.border },
  dragHint: { fontSize: 10, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 3 },
  fixedTop: { marginBottom: 6 },
  typeToggle: { flexDirection: 'row', gap: t.spacing.md, marginBottom: 8 },
  typeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: t.spacing.sm, paddingVertical: 10, borderRadius: t.radius.button, borderWidth: 1.5, borderColor: t.colors.border },
  typeBtnIncome: { backgroundColor: t.colors.success, borderColor: t.colors.success },
  typeBtnExpense: { backgroundColor: t.colors.danger, borderColor: t.colors.danger },
  typeText: { fontSize: 14, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.medium },
  typeTextActive: { color: t.colors.white },
  amountHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  amountDisplay: { fontSize: 28, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  aiScanBtns: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  aiScanChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.colors.primaryLight, borderWidth: 1, borderColor: `${t.colors.primary}40`, paddingHorizontal: 10, paddingVertical: 6, borderRadius: t.radius.pill },
  aiScanText: { fontSize: 12, fontFamily: t.typography.bodySemiBold, color: t.colors.primary },
  aiCameraIconBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: t.colors.primaryLight, justifyContent: 'center', alignItems: 'center' },
  metaBarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  dateBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  dateBtnText: { fontSize: 13, fontFamily: t.typography.bodyMedium, color: t.colors.primary },
  methodInlineRow: { flexDirection: 'row', gap: 4 },
  pmChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: t.radius.pill, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border },
  pmChipActive: { backgroundColor: t.colors.dark, borderColor: t.colors.dark },
  pmChipText: { fontSize: 11, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  pmChipTextActive: { color: t.colors.white, fontFamily: t.typography.bodySemiBold },
  middleScroll: { flex: 1, marginTop: 6 },
  middleScrollContent: { paddingBottom: 10 },
  modeSwitchRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  modeChip: { flex: 1, paddingVertical: 7, borderRadius: t.radius.pill, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border, alignItems: 'center' },
  modeChipActive: { backgroundColor: t.colors.primaryLight, borderColor: t.colors.primary },
  modeChipText: { fontSize: 12, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  modeChipTextActive: { color: t.colors.primary, fontFamily: t.typography.bodySemiBold },
  statusSwitchRow: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  statusChip: { flex: 1, paddingVertical: 6, borderRadius: t.radius.button, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border, alignItems: 'center' },
  statusChipPaid: { backgroundColor: t.colors.success, borderColor: t.colors.success },
  statusChipUtang: { backgroundColor: t.colors.secondary, borderColor: t.colors.secondary },
  statusChipText: { fontSize: 11, fontFamily: t.typography.bodySemiBold, color: t.colors.medium },
  statusChipTextActive: { color: t.colors.white },
  utangBox: { backgroundColor: t.colors.secondaryLight, borderWidth: 1, borderColor: `${t.colors.secondary}45`, borderRadius: 14, padding: 10, marginBottom: 10 },
  utangBoxTitle: { fontSize: 11, fontFamily: t.typography.bodyBold, color: t.colors.secondary, textTransform: 'uppercase', marginBottom: 6 },
  utangRow: { flexDirection: 'row', gap: 8 },
  dueDateBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8 },
  dueDateText: { fontSize: 12, fontFamily: t.typography.bodySemiBold, color: t.colors.secondary },
  barcodeRow: { flexDirection: 'row', gap: 6, marginBottom: 6, alignItems: 'center' },
  barcodeInput: { flex: 1, backgroundColor: t.colors.background, borderRadius: t.radius.input, borderWidth: 1.5, borderColor: t.colors.border, paddingHorizontal: 12, paddingVertical: 0, textAlignVertical: 'center', fontSize: 14, fontFamily: t.typography.body, color: t.colors.dark, height: 42 },
  barcodeInputError: { borderColor: t.colors.danger },
  barcodeErrorText: { color: t.colors.danger, fontSize: 12, fontFamily: t.typography.body, marginBottom: 4 },
  barcodeBtn: { backgroundColor: t.colors.primary, borderRadius: t.radius.input, width: 42, height: 40, justifyContent: 'center', alignItems: 'center' },
  sectionLabel: { fontSize: 12, fontFamily: t.typography.bodyBold, fontWeight: '700', color: t.colors.medium, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  emptyInventoryText: { fontSize: 13, fontFamily: t.typography.body, color: t.colors.medium, paddingVertical: 12 },
  itemScrollContent: { paddingRight: t.spacing.lg },
  itemCard: { width: 126, backgroundColor: t.colors.background, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.md, marginRight: t.spacing.md, alignItems: 'center' },
  itemGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md },
  itemCardGrid: { width: '47%', backgroundColor: t.colors.background, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.md, alignItems: 'center' },
  itemIcon: { width: 34, height: 34, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginBottom: 4 },
  itemName: { fontSize: 12, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.dark, textAlign: 'center' },
  itemNameGrid: { fontSize: 13, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.dark, textAlign: 'center' },
  itemPrice: { fontSize: 13, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.primary, marginTop: 2 },
  itemStock: { fontSize: 10, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 2 },
  cartContainer: { marginTop: 10 },
  cartHeaderLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  profitPreview: { fontSize: 11, fontFamily: t.typography.bodySemiBold, color: t.colors.success },
  cartRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  cartInfo: { flex: 1 },
  cartName: { fontSize: 14, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.dark },
  cartMeta: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium },
  qtyControls: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 8 },
  qtyBtn: { width: 26, height: 26, borderRadius: 13, backgroundColor: t.colors.primaryLight, justifyContent: 'center', alignItems: 'center' },
  qtyText: { fontSize: 14, fontFamily: t.typography.bodySemiBold, color: t.colors.dark },
  cartTotal: { fontSize: 14, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, minWidth: 70, textAlign: 'right' },
  removeBtn: { padding: 4 },
  categoryRow: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  categoryChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: t.radius.pill, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border },
  categoryChipActive: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  categoryChipText: { fontSize: 12, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  categoryChipTextActive: { color: t.colors.white, fontFamily: t.typography.bodySemiBold },
  quickAmountRow: { flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap', marginBottom: 10 },
  quickAmountChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: t.radius.pill, backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border },
  quickAmountText: { fontSize: 12, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.primary },
  inputGroup: { marginBottom: 10 },
  label: { fontSize: 12, fontFamily: t.typography.bodyBold, fontWeight: '700', color: t.colors.medium, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  input: { backgroundColor: t.colors.surface, borderRadius: t.radius.input, borderWidth: 1.5, borderColor: t.colors.border, paddingHorizontal: 12, paddingVertical: 0, textAlignVertical: 'center', fontSize: 14, fontFamily: t.typography.body, color: t.colors.dark, height: 44 },
  bottomButtons: { marginTop: 6 },
  saveBtn: { backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: 13, alignItems: 'center', marginBottom: 6 },
  saveText: { color: t.colors.white, fontSize: 15, fontFamily: t.typography.bodySemiBold, fontWeight: '600' },
  cancelBtn: { backgroundColor: t.colors.background, borderRadius: t.radius.button, paddingVertical: 10, alignItems: 'center' },
  cancelText: { fontSize: 14, fontFamily: t.typography.bodySemiBold, color: t.colors.medium },
});

export default AddTransactionModal;
