const { setGlobalOptions } = require('firebase-functions/v2');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const { GoogleGenAI } = require('@google/genai');

setGlobalOptions({ region: 'asia-southeast1' });

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const BATCH_CHUNK_SIZE = 450;
const MAX_CHAT_HISTORY = 50;

let genAIClient = null;
function getGenAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new HttpsError('failed-precondition', 'GEMINI_API_KEY is not configured on the server.');
  }
  if (!genAIClient) {
    genAIClient = new GoogleGenAI({ apiKey });
  }
  return genAIClient;
}

function getManilaDateParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const formatted = formatter.format(date); // YYYY-MM-DD
  const [year, month, day] = formatted.split('-').map((n) => parseInt(n, 10));
  return { formatted, year, month, day };
}

function getDaysInMonth(year, month1Based) {
  return new Date(year, month1Based, 0).getDate();
}

function clampDay(year, month1Based, dayOfMonth) {
  const parsed = parseInt(dayOfMonth, 10);
  const safe = Number.isNaN(parsed) ? 1 : parsed;
  return Math.max(1, Math.min(safe, getDaysInMonth(year, month1Based)));
}

function calculateNextDueManila(frequency, dayOfMonth) {
  const { year, month, day } = getManilaDateParts(new Date());

  if (frequency === 'monthly') {
    const nextMonthDate = new Date(Date.UTC(year, month, 1));
    const nextYear = nextMonthDate.getUTCFullYear();
    const nextMonth = nextMonthDate.getUTCMonth() + 1;
    const targetDay = clampDay(nextYear, nextMonth, dayOfMonth);
    return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
  }

  if (frequency === 'yearly') {
    const nextYear = year + 1;
    const targetDay = clampDay(nextYear, month, dayOfMonth);
    return `${nextYear}-${String(month).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
  }

  const incrementDays = frequency === 'weekly' ? 7 : 1;
  const nextDate = new Date(Date.UTC(year, month - 1, day + incrementDays));
  const ny = nextDate.getUTCFullYear();
  const nm = String(nextDate.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(nextDate.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

async function deleteDocsInChunks(docRefs) {
  for (let i = 0; i < docRefs.length; i += BATCH_CHUNK_SIZE) {
    const batch = db.batch();
    const slice = docRefs.slice(i, i + BATCH_CHUNK_SIZE);
    slice.forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

function isExpoPushToken(token) {
  return typeof token === 'string' &&
    (token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken['));
}

async function sendPushNotification({ token, title, body, data = {} }) {
  if (!token) return;

  if (isExpoPushToken(token)) {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: token,
        sound: 'default',
        title,
        body,
        data,
        priority: 'high',
      }),
    });
    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Expo push HTTP ${response.status}: ${errText}`);
    }
    return;
  }

  await admin.messaging().send({
    notification: { title, body },
    token,
    data,
    android: { priority: 'high' },
    apns: { headers: { 'apns-priority': '10' } },
  });
}

async function buildLiveBusinessSnapshot(activeBiz) {
  if (!activeBiz) return 'No active business selected yet.';
  const { year, month } = getManilaDateParts(new Date());
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const monthStart = `${monthPrefix}-01`;

  const [txSnap, invSnap] = await Promise.all([
    db.collection('transactions').where('business_id', '==', activeBiz.id).get(),
    db.collection('inventory').where('business_id', '==', activeBiz.id).get(),
  ]);

  let monthSales = 0;
  let monthCollected = 0;
  let monthExpenses = 0;
  let monthCogs = 0;
  let totalUnpaidUtang = 0;
  const debtors = [];
  const productCounts = {};

  txSnap.forEach((docSnap) => {
    const tx = docSnap.data();
    const amt = Number(tx.amount) || 0;
    const bal = tx.balance_due !== undefined ? Number(tx.balance_due) || 0 : 0;

    if (tx.type === 'sale' && bal > 0) {
      totalUnpaidUtang += bal;
      if (tx.customer_name) {
        debtors.push(`${tx.customer_name} (₱${bal.toFixed(2)})`);
      }
    }

    if (tx.date >= monthStart) {
      if (tx.type === 'sale') {
        monthSales += amt;
        const paid = tx.amount_paid !== undefined ? Number(tx.amount_paid) || 0 : (tx.is_utang ? 0 : amt);
        monthCollected += paid;
        monthCogs += Number(tx.total_cost) || 0;
        if (Array.isArray(tx.items)) {
          tx.items.forEach((it) => {
            const key = it.name || 'Item';
            productCounts[key] = (productCounts[key] || 0) + (Number(it.quantity) || 0);
          });
        }
      } else {
        monthExpenses += amt;
      }
    }
  });

  const lowStock = [];
  invSnap.forEach((docSnap) => {
    const item = docSnap.data();
    if (Number(item.current_stock) <= Number(item.low_stock_threshold)) {
      lowStock.push(`${item.item_name} (${item.current_stock} ${item.unit || 'pcs'})`);
    }
  });

  const topProducts = Object.entries(productCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, qty]) => `${name} (${qty} sold)`)
    .join(', ');

  return [
    `Active Business: ${activeBiz.business_name} (${activeBiz.business_type})`,
    `Month (${monthPrefix}) Gross Sales: ₱${monthSales.toFixed(2)} (Cash Collected: ₱${monthCollected.toFixed(2)})`,
    `Month COGS: ₱${monthCogs.toFixed(2)} | Gross Profit: ₱${(monthSales - monthCogs).toFixed(2)}`,
    `Month Expenses: ₱${monthExpenses.toFixed(2)}`,
    `Active Uncollected Utang (Receivables): ₱${totalUnpaidUtang.toFixed(2)}` +
      (debtors.length ? ` [${debtors.slice(0, 5).join(', ')}]` : ''),
    `Inventory Count: ${invSnap.size} items | Low/Out of Stock (${lowStock.length}): ` +
      (lowStock.slice(0, 8).join(', ') || 'None'),
    `Top Selling Products This Month: ${topProducts || 'No itemized sales yet'}`,
  ].join('\n');
}

// =============================================
// GEMINI AI CHATBOT (Live Business Context)
// =============================================
exports.geminiChat = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'User must be authenticated.');
  }

  const { message, chatId, businessId } = request.data || {};
  const trimmedMessage = typeof message === 'string' ? message.trim() : '';
  if (!trimmedMessage) {
    throw new HttpsError('invalid-argument', 'A non-empty message is required.');
  }
  if (trimmedMessage.length > 1000) {
    throw new HttpsError('invalid-argument', 'Message exceeds 1000 character limit.');
  }

  const userId = request.auth.uid;

  try {
    let history = [];
    if (chatId) {
      const historyDoc = await db.collection('chat_history').doc(String(chatId)).get();
      if (historyDoc.exists) {
        const docData = historyDoc.data();
        if (docData.user_id !== userId) {
          throw new HttpsError('permission-denied', 'Not authorized to access this chat.');
        }
        history = Array.isArray(docData.messages) ? docData.messages : [];
      }
    }

    const [userDoc, businessesSnapshot] = await Promise.all([
      db.collection('users').doc(userId).get(),
      db.collection('businesses').where('owner_uid', '==', userId).get(),
    ]);

    const userData = userDoc.exists ? userDoc.data() : {};
    const businesses = businessesSnapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    const activeBiz =
      businesses.find((b) => b.id === businessId) || businesses[0] || null;

    const liveSnapshot = await buildLiveBusinessSnapshot(activeBiz);

    const bizSummary = businesses.length > 0 ?
      businesses.map((b) => `- ${b.business_name} (${b.business_type})`).join('\n') :
      '- None yet';

    const recentContext = history
      .slice(-6)
      .map((m) => `${m.role}: ${m.text}`)
      .join('\n');

    const contextPrompt = [
      'You are KITA-LOG AI Assistant, a financial and inventory advisor for small businesses in the Philippines.',
      'You help Sari-sari stores, ukay-ukay shops, online sellers, and micro-enterprises.',
      'Use the REAL live business metrics below when answering questions about sales, profit, utang, or stock.',
      '',
      `User: ${userData.username || 'Business Owner'} (${businesses.length} business(es))`,
      'All Businesses:',
      bizSummary,
      '',
      'Live Active Business Snapshot:',
      liveSnapshot,
      '',
      'Provide practical, accurate advice in English or Tagalog matching the user\'s language.',
      'Keep answers concise (2-3 short paragraphs max) and actionable.',
      '',
      'Recent conversation:',
      recentContext,
      '',
      `User: ${trimmedMessage}`,
      'Assistant:',
    ].join('\n');

    const ai = getGenAIClient();
    const modelName = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const result = await ai.models.generateContent({
      model: modelName,
      contents: contextPrompt,
    });
    const replyText = (result && result.text) ? result.text.trim() : 'I could not generate a reply right now.';

    const nowIso = new Date().toISOString();
    const updatedMessages = [
      ...history,
      { role: 'user', text: trimmedMessage, timestamp: nowIso },
      { role: 'assistant', text: replyText, timestamp: nowIso },
    ].slice(-MAX_CHAT_HISTORY);

    let activeChatId = chatId ? String(chatId) : null;
    if (activeChatId) {
      await db.collection('chat_history').doc(activeChatId).set({
        user_id: userId,
        messages: updatedMessages,
        updated_at: nowIso,
      }, { merge: true });
    } else {
      const newDoc = await db.collection('chat_history').add({
        user_id: userId,
        messages: updatedMessages,
        created_at: nowIso,
        updated_at: nowIso,
        title: trimmedMessage.substring(0, 50),
      });
      activeChatId = newDoc.id;
    }

    return {
      chatId: activeChatId,
      response: replyText,
      messages: updatedMessages,
    };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error('Gemini chat error:', error);
    throw new HttpsError('internal', 'Failed to generate AI response.');
  }
});

// =============================================
// GEMINI VISION RECEIPT & LISTA SCANNER
// =============================================
exports.scanReceiptImage = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'User must be authenticated.');
  }

  const { base64Image, mimeType } = request.data || {};
  if (!base64Image || typeof base64Image !== 'string') {
    throw new HttpsError('invalid-argument', 'base64Image is required.');
  }
  if (base64Image.length > 8 * 1024 * 1024) {
    throw new HttpsError('invalid-argument', 'Image payload is too large (max 6MB).');
  }

  const safeMime =
    typeof mimeType === 'string' && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';
  const { formatted: todayStr } = getManilaDateParts(new Date());

  try {
    const ai = getGenAIClient();
    const modelName = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

    const prompt = [
      'Analyze this receipt, supplier invoice, or handwritten Filipino store lista/utang note.',
      'Return ONLY valid JSON (no markdown fences) with this exact structure:',
      '{',
      '  "type": "expense" or "sale",',
      '  "amount": number (total amount in PHP, > 0),',
      '  "description": "short summary of store/items",',
      '  "category_id": one of ["Supplies","Rent & Utilities","Marketing","Travel","Subscriptions","Other"],',
      `  "date": "YYYY-MM-DD" (default "${todayStr}" if unreadable),`,
      '  "payment_method": one of ["Cash","GCash","Maya","COD"],',
      '  "is_utang": boolean (true if marked utang/lista/unpaid credit),',
      '  "customer_name": "customer name if utang/sale, else empty string",',
      '  "items": [{"name": "string", "quantity": number, "price": number}]',
      '}',
    ].join('\n');

    const result = await ai.models.generateContent({
      model: modelName,
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { mimeType: safeMime, data: base64Image } },
          ],
        },
      ],
    });

    const rawText = (result && result.text ? result.text : '').trim();
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const parsed = JSON.parse(cleaned);

    return {
      type: parsed.type === 'sale' ? 'sale' : 'expense',
      amount: Math.max(0, Number(parsed.amount) || 0),
      description: String(parsed.description || 'Scanned receipt').slice(0, 300),
      category_id: String(parsed.category_id || 'Supplies'),
      date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : todayStr,
      payment_method: ['Cash', 'GCash', 'Maya', 'COD'].includes(parsed.payment_method) ?
        parsed.payment_method :
        'Cash',
      is_utang: Boolean(parsed.is_utang),
      customer_name: String(parsed.customer_name || '').slice(0, 120),
      items: Array.isArray(parsed.items) ? parsed.items.slice(0, 30) : [],
    };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error('Receipt scan error:', error);
    throw new HttpsError('internal', 'Could not extract receipt details from this image.');
  }
});

// =============================================
// SUBSCRIPTION ENTITLEMENT MANAGEMENT
// =============================================
exports.updateSubscriptionPlan = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'User must be authenticated.');
  }

  const { action, paymentReference, provider } = request.data || {};
  if (action !== 'unlock' && action !== 'cancel') {
    throw new HttpsError('invalid-argument', 'Action must be "unlock" or "cancel".');
  }

  const uid = request.auth.uid;
  const unlocked = action === 'unlock';
  const nowIso = new Date().toISOString();
  const safeProvider = provider === 'Maya' ? 'Maya' : 'GCash';

  await db.collection('user_settings').doc(uid).set({
    business_limit_unlocked: unlocked,
    updated_at: nowIso,
  }, { merge: true });

  const refSuffix = paymentReference ?
    ` (Ref: ${String(paymentReference).slice(0, 40)})` : '';

  await db.collection('notifications').add({
    user_id: uid,
    type: 'subscription',
    title: unlocked ? 'KITA-LOG Pro Activated (₱199/mo)' : 'KITA-LOG Pro Cancelled',
    body: unlocked ?
      `Unlimited shops & full AI unlocked via ${safeProvider}${refSuffix}.` :
      'Your account has returned to the Free Plan (₱0 • up to 2 shops & 5 free AI uses/month).',
    read: false,
    created_at: nowIso,
  });

  return { success: true, business_limit_unlocked: unlocked };
});

// =============================================
// BUSINESS DELETION (Cascade)
// =============================================
exports.deleteBusinessCascade = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'User must be authenticated.');
  }

  const { businessId } = request.data || {};
  if (!businessId || typeof businessId !== 'string') {
    throw new HttpsError('invalid-argument', 'A valid businessId is required.');
  }

  const userId = request.auth.uid;

  try {
    const businessRef = db.collection('businesses').doc(businessId);
    const businessDoc = await businessRef.get();
    if (!businessDoc.exists) {
      throw new HttpsError('not-found', 'Business not found.');
    }
    if (businessDoc.data().owner_uid !== userId) {
      throw new HttpsError('permission-denied', 'Not authorized to delete this business.');
    }

    const childCollections = ['inventory', 'transactions', 'budgets', 'recurring_transactions'];
    for (const colName of childCollections) {
      const snap = await db.collection(colName).where('business_id', '==', businessId).get();
      if (!snap.empty) {
        await deleteDocsInChunks(snap.docs.map((d) => d.ref));
      }
    }

    const membersSnap = await db
      .collection('business_members')
      .doc(businessId)
      .collection('members')
      .get();
    if (!membersSnap.empty) {
      await deleteDocsInChunks(membersSnap.docs.map((d) => d.ref));
    }

    await db.collection('business_members').doc(businessId).delete();
    await businessRef.delete();

    return { success: true, message: 'Business deleted successfully.' };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error('Business deletion error:', error);
    throw new HttpsError('internal', 'Failed to delete business.');
  }
});

// =============================================
// DAILY SUMMARY (8:00 PM Asia/Manila)
// =============================================
exports.generateDailySummary = onSchedule(
  { schedule: '0 20 * * *', timeZone: 'Asia/Manila' },
  async () => {
    const { formatted: todayStr } = getManilaDateParts(new Date());

    try {
      const settingsSnapshot = await db.collection('user_settings').get();
      for (const settingsDoc of settingsSnapshot.docs) {
        const sData = settingsDoc.data();
        if (sData.notifications_enabled === false) continue;

        const uid = settingsDoc.id;
        try {
          const businessesSnapshot = await db
            .collection('businesses')
            .where('owner_uid', '==', uid)
            .get();
          if (businessesSnapshot.empty) continue;

          let totalSales = 0;
          let totalExpenses = 0;
          let transactionCount = 0;

          for (const bizDoc of businessesSnapshot.docs) {
            const txSnapshot = await db
              .collection('transactions')
              .where('business_id', '==', bizDoc.id)
              .where('date', '==', todayStr)
              .get();

            txSnapshot.forEach((txDoc) => {
              const tx = txDoc.data();
              if (tx.type === 'sale') {
                totalSales += Number(tx.amount) || 0;
              } else {
                totalExpenses += Number(tx.amount) || 0;
              }
              transactionCount++;
            });
          }

          const netIncome = totalSales - totalExpenses;
          const title = 'KITA-LOG Daily Summary';
          const body = `Today (${todayStr}): ${transactionCount} tx • ` +
            `₱${totalSales.toLocaleString()} sales • ` +
            `${netIncome >= 0 ? '+' : '-'}₱${Math.abs(netIncome).toLocaleString()} net`;

          await db.collection('notifications').add({
            user_id: uid,
            type: 'daily_summary',
            title,
            body,
            read: false,
            created_at: new Date().toISOString(),
          });

          if (sData.notification_token) {
            await sendPushNotification({
              token: sData.notification_token,
              title,
              body,
              data: { screen: 'Dashboard', type: 'daily_summary' },
            });
          }
        } catch (userErr) {
          console.error(`Failed daily summary for user ${uid}:`, userErr);
        }
      }
    } catch (error) {
      console.error('Daily summary error:', error);
    }
  },
);

// =============================================
// LOW STOCK ALERTS (9:00 AM Asia/Manila)
// =============================================
exports.checkLowStock = onSchedule(
  { schedule: '0 9 * * *', timeZone: 'Asia/Manila' },
  async () => {
    try {
      const settingsSnapshot = await db.collection('user_settings').get();
      for (const settingsDoc of settingsSnapshot.docs) {
        const sData = settingsDoc.data();
        if (sData.notifications_enabled === false) continue;

        const uid = settingsDoc.id;
        const businessesSnapshot = await db
          .collection('businesses')
          .where('owner_uid', '==', uid)
          .get();
        if (businessesSnapshot.empty) continue;

        const lowItems = [];
        for (const bizDoc of businessesSnapshot.docs) {
          const invSnap = await db
            .collection('inventory')
            .where('business_id', '==', bizDoc.id)
            .get();
          invSnap.forEach((itemDoc) => {
            const d = itemDoc.data();
            if (Number(d.current_stock) <= Number(d.low_stock_threshold)) {
              lowItems.push({
                name: d.item_name,
                stock: d.current_stock,
              });
            }
          });
        }

        if (lowItems.length === 0) continue;

        const preview = lowItems.slice(0, 5).map((i) => `${i.name} (${i.stock} left)`).join(', ');
        const extra = lowItems.length > 5 ? ` +${lowItems.length - 5} more` : '';
        const title = 'Low Stock Alert';
        const body = `${lowItems.length} item(s) running low: ${preview}${extra}`;

        await db.collection('notifications').add({
          user_id: uid,
          type: 'low_stock',
          title,
          body,
          read: false,
          created_at: new Date().toISOString(),
        });

        if (sData.notification_token) {
          try {
            await sendPushNotification({
              token: sData.notification_token,
              title,
              body,
              data: { screen: 'Stock', type: 'low_stock' },
            });
          } catch (pushErr) {
            console.error(`Low stock push failed for ${uid}:`, pushErr);
          }
        }
      }
    } catch (error) {
      console.error('Low stock check error:', error);
    }
  },
);

// =============================================
// RECURRING TRANSACTIONS GENERATOR (6:00 AM Asia/Manila)
// =============================================
exports.generateRecurringTransactions = onSchedule(
  { schedule: '0 6 * * *', timeZone: 'Asia/Manila' },
  async () => {
    const { formatted: todayStr } = getManilaDateParts(new Date());

    try {
      const snapshot = await db
        .collection('recurring_transactions')
        .where('next_due', '<=', todayStr)
        .get();

      if (snapshot.empty) return;

      const docsPerBatch = Math.floor(BATCH_CHUNK_SIZE / 2);
      const nowIso = new Date().toISOString();

      for (let i = 0; i < snapshot.docs.length; i += docsPerBatch) {
        const batch = db.batch();
        const slice = snapshot.docs.slice(i, i + docsPerBatch);

        for (const recDoc of slice) {
          const data = recDoc.data();
          const txRef = db.collection('transactions').doc();
          batch.set(txRef, {
            business_id: data.business_id,
            type: data.type === 'sale' ? 'sale' : 'expense',
            amount: Number(data.amount) || 0,
            description: data.name || 'Recurring Transaction',
            category_id: data.category_id || 'Subscriptions',
            payment_method: data.payment_method || 'Cash',
            date: todayStr,
            time: '06:00',
            items: [],
            recurring_id: recDoc.id,
            created_at: nowIso,
          });

          const nextDue = calculateNextDueManila(data.frequency, data.day_of_month);
          batch.update(recDoc.ref, { next_due: nextDue, updated_at: nowIso });
        }

        await batch.commit();
      }
    } catch (error) {
      console.error('Recurring transactions error:', error);
    }
  },
);

// =============================================
// DATA CLEANUP (30 days old notifications)
// =============================================
exports.cleanupOldData = onSchedule(
  { schedule: '0 2 * * 0', timeZone: 'Asia/Manila' },
  async () => {
    const cutoffDate = new Date(Date.now() - 30 * 86400000);
    const cutoffIso = cutoffDate.toISOString();

    try {
      const notificationsSnapshot = await db
        .collection('notifications')
        .where('created_at', '<', cutoffIso)
        .get();

      if (!notificationsSnapshot.empty) {
        await deleteDocsInChunks(notificationsSnapshot.docs.map((d) => d.ref));
      }
    } catch (error) {
      console.error('Cleanup error:', error);
    }
  },
);
