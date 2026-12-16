import { getFunctions, httpsCallable } from 'firebase/functions';
import { getApp } from 'firebase/app';
import { auth } from '../../firebase';
import {
  addDocument,
  getDocuments,
  getSingleDocument,
  updateDocument,
} from './firestoreService';
import { getCurrentMonthString, getLocalDateString, getMonthStartString } from '../utils/dateUtils';
import {
  computeProfitAndProductAnalytics,
  getSaleCollectionBreakdown,
} from '../utils/analyticsUtils';

export const FUNCTIONS_REGION = 'asia-southeast1';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-lite-latest',
];
const MAX_CHAT_HISTORY = 50;

export function getAppFunctions() {
  return getFunctions(getApp(), FUNCTIONS_REGION);
}

export function getClientGeminiConfig() {
  const apiKey = (process.env.EXPO_PUBLIC_GEMINI_API_KEY || '').trim();
  const isPlaceholder = !apiKey || apiKey === 'your_gemini_api_key_here';
  const rawModel = (process.env.EXPO_PUBLIC_GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  // Automatically upgrade retired gemini-2.5-flash default to gemini-3.5-flash-lite
  const model =
    !rawModel || rawModel === 'gemini-2.5-flash' ? DEFAULT_GEMINI_MODEL : rawModel;

  return {
    apiKey: isPlaceholder ? '' : apiKey,
    model,
  };
}

function parseGeminiApiError(status, rawText) {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed?.error?.message) {
      return `Gemini API (${status}): ${parsed.error.message}`;
    }
  } catch (_) {
    // ignore JSON parse errors
  }
  return `Gemini API HTTP ${status}: ${String(rawText || '').slice(0, 200)}`;
}

async function callSingleGeminiModel({ apiKey, model, parts, responseMimeType = null }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const body = {
    contents: [{ role: 'user', parts }],
  };
  if (responseMimeType) {
    body.generationConfig = { responseMimeType };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(parseGeminiApiError(res.status, errText));
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  const candidateParts = json?.candidates?.[0]?.content?.parts || [];
  const visibleParts = candidateParts.filter((p) => !p?.thought);
  const partsToJoin = visibleParts.length > 0 ? visibleParts : candidateParts;
  return partsToJoin
    .map((p) => p?.text || '')
    .join('')
    .trim();
}

async function callGeminiRestApi({ apiKey, model, parts, responseMimeType = null }) {
  const modelsToTry = Array.from(new Set([model, ...FALLBACK_GEMINI_MODELS].filter(Boolean)));
  let lastError = null;

  for (const candidateModel of modelsToTry) {
    try {
      return await callSingleGeminiModel({
        apiKey,
        model: candidateModel,
        parts,
        responseMimeType,
      });
    } catch (err) {
      lastError = err;
      const retryableModelError =
        err?.status === 404 || err?.status === 429 || err?.status === 500 || err?.status === 503;
      if (!retryableModelError) {
        throw err;
      }
    }
  }

  throw lastError || new Error('Failed to reach Gemini API.');
}

async function buildClientLiveSnapshot(uid, businessId) {
  try {
    const businesses = await getDocuments('businesses', [
      { field: 'owner_uid', operator: '==', value: uid },
    ]);
    const activeBiz = businesses.find((b) => b.id === businessId) || businesses[0] || null;
    if (!activeBiz) {
      return {
        businesses,
        snapshotText: 'No businesses created yet.',
      };
    }

    const monthPrefix = getCurrentMonthString();
    const monthStart = getMonthStartString();

    const [allTx, invDocs] = await Promise.all([
      getDocuments(
        'transactions',
        [{ field: 'business_id', operator: '==', value: activeBiz.id }],
        { orderByField: 'date', orderDirection: 'desc', limit: 300 }
      ).catch(() =>
        getDocuments('transactions', [
          { field: 'business_id', operator: '==', value: activeBiz.id },
        ]).catch(() => [])
      ),
      getDocuments('inventory', [
        { field: 'business_id', operator: '==', value: activeBiz.id },
      ]).catch(() => []),
    ]);

    const monthTx = allTx.filter((tx) => (tx.date || '') >= monthStart);
    const profitReport = computeProfitAndProductAnalytics(monthTx, invDocs);

    let totalActiveUtang = 0;
    const debtors = [];
    allTx.forEach((tx) => {
      if (tx.type === 'sale') {
        const { balanceDue } = getSaleCollectionBreakdown(tx);
        if (balanceDue > 0) {
          totalActiveUtang += balanceDue;
          if (tx.customer_name) {
            debtors.push(`${tx.customer_name} (₱${balanceDue.toFixed(2)})`);
          }
        }
      }
    });

    const lowStock = invDocs
      .filter((i) => Number(i.current_stock) <= Number(i.low_stock_threshold))
      .map((i) => `${i.item_name} (${i.current_stock} ${i.unit || 'pcs'})`);

    const topSellersText = profitReport.topSellers
      .map((p) => `${p.name} (${p.unitsSold} sold, ₱${p.profit.toFixed(2)} profit)`)
      .join(', ');

    const snapshotText = [
      `Active Business: ${activeBiz.business_name} (${activeBiz.business_type})`,
      `Month (${monthPrefix}) Gross Sales: ₱${profitReport.grossRevenue.toFixed(2)} (Cash Collected: ₱${profitReport.collectedRevenue.toFixed(2)})`,
      `Month COGS: ₱${profitReport.totalCogs.toFixed(2)} | Gross Profit: ₱${profitReport.grossProfit.toFixed(2)} (${profitReport.grossMarginPct}% margin)`,
      `Month Operating Expenses: ₱${profitReport.operatingExpenses.toFixed(2)} | True Net Profit: ₱${profitReport.netProfit.toFixed(2)}`,
      `Total Uncollected Utang (Receivables): ₱${totalActiveUtang.toFixed(2)}` +
        (debtors.length ? ` [${debtors.slice(0, 5).join(', ')}]` : ''),
      `Inventory Count: ${invDocs.length} items | Low/Out of Stock (${lowStock.length}): ` +
        (lowStock.slice(0, 8).join(', ') || 'None'),
      `Top Selling Products This Month: ${topSellersText || 'No itemized sales yet'}`,
    ].join('\n');

    return { businesses, snapshotText };
  } catch (err) {
    console.warn('Live snapshot fallback:', err?.message);
    return {
      businesses: [],
      snapshotText: 'Live business metrics temporarily unavailable.',
    };
  }
}

/**
 * Sends a chat message to KITA-LOG AI.
 * - On the Free Spark Plan (when EXPO_PUBLIC_GEMINI_API_KEY is set in .env), calls
 *   Gemini directly with live Firestore business metrics and persists chat_history.
 * - Otherwise falls back to the deployed `geminiChat` Cloud Function.
 */
export async function sendChatMessage(message, chatId = null, businessId = null) {
  const { apiKey, model } = getClientGeminiConfig();

  if (!apiKey) {
    try {
      const geminiChat = httpsCallable(getAppFunctions(), 'geminiChat');
      const result = await geminiChat({ message, chatId, businessId });
      return result.data;
    } catch (_) {
      const envErr = new Error(
        'EXPO_PUBLIC_GEMINI_API_KEY is not loaded in the running app bundle yet. Stop your Expo terminal (Ctrl + C) and restart with: npx expo start --web -c'
      );
      envErr.code = 'MISSING_EXPO_GEMINI_KEY';
      throw envErr;
    }
  }

  const currentUser = auth.currentUser;
  const uid = currentUser?.uid || null;
  const trimmedMessage = String(message || '').trim();
  if (!trimmedMessage) {
    throw new Error('Message is required.');
  }

  let existingDoc = null;
  let history = [];
  if (chatId && uid) {
    existingDoc = await getSingleDocument('chat_history', String(chatId)).catch(() => null);
    if (existingDoc && existingDoc.user_id === uid && Array.isArray(existingDoc.messages)) {
      history = existingDoc.messages;
    }
  }

  const [userDoc, { businesses, snapshotText }] = uid
    ? await Promise.all([
        getSingleDocument('users', uid).catch(() => null),
        buildClientLiveSnapshot(uid, businessId),
      ])
    : [null, { businesses: [], snapshotText: 'Guest session.' }];

  const bizListText =
    businesses.length > 0
      ? businesses.map((b) => `- ${b.business_name} (${b.business_type})`).join('\n')
      : '- None yet';

  const recentContext = history
    .slice(-6)
    .map((m) => `${m.role}: ${m.text}`)
    .join('\n');

  const prompt = [
    'You are KITA-LOG AI Assistant, a financial and inventory advisor for small businesses in the Philippines.',
    'You help Sari-sari stores, ukay-ukay shops, online sellers, and micro-enterprises.',
    'Use the REAL live business metrics below when answering questions about sales, profit, utang, or stock.',
    '',
    `User: ${userDoc?.username || currentUser?.email || 'Business Owner'} (${businesses.length} business(es))`,
    'All Businesses:',
    bizListText,
    '',
    'Live Active Business Snapshot:',
    snapshotText,
    '',
    "Provide practical, accurate advice in English or Tagalog matching the user's language.",
    'Keep answers concise (2-3 short paragraphs max) and actionable.',
    '',
    'Recent conversation:',
    recentContext,
    '',
    `User: ${trimmedMessage}`,
    'Assistant:',
  ].join('\n');

  const replyText =
    (await callGeminiRestApi({
      apiKey,
      model,
      parts: [{ text: prompt }],
    })) || 'I could not generate a reply right now.';

  const nowIso = new Date().toISOString();
  const updatedMessages = [
    ...history,
    { role: 'user', text: trimmedMessage, timestamp: nowIso },
    { role: 'assistant', text: replyText, timestamp: nowIso },
  ].slice(-MAX_CHAT_HISTORY);

  let activeChatId = existingDoc ? String(chatId) : null;
  if (uid) {
    if (activeChatId) {
      await updateDocument('chat_history', activeChatId, {
        messages: updatedMessages,
        updated_at: nowIso,
      }).catch(() => {});
    } else {
      const newDoc = await addDocument('chat_history', {
        user_id: uid,
        messages: updatedMessages,
        title: trimmedMessage.substring(0, 50),
        created_at: nowIso,
        updated_at: nowIso,
      }).catch(() => null);
      if (newDoc?.id) {
        activeChatId = newDoc.id;
      }
    }
  }

  return {
    chatId: activeChatId,
    response: replyText,
    messages: updatedMessages,
  };
}

/**
 * Scans a receipt or handwritten lista photo using Gemini Flash Vision.
 * Supports Free Spark Plan mode via EXPO_PUBLIC_GEMINI_API_KEY as well as Cloud Functions.
 */
export async function scanReceiptWithAI({
  base64Image,
  mimeType = 'image/jpeg',
  businessId = null,
}) {
  const { apiKey, model } = getClientGeminiConfig();

  if (!apiKey) {
    try {
      const scanFn = httpsCallable(getAppFunctions(), 'scanReceiptImage');
      const result = await scanFn({ base64Image, mimeType, businessId });
      return result.data;
    } catch (_) {
      const envErr = new Error(
        'Restart Expo with npx expo start -c so EXPO_PUBLIC_GEMINI_API_KEY loads from .env'
      );
      envErr.code = 'MISSING_EXPO_GEMINI_KEY';
      throw envErr;
    }
  }

  const todayStr = getLocalDateString();
  const safeMime =
    typeof mimeType === 'string' && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';

  const prompt = [
    'Analyze this receipt, supplier invoice, or handwritten Filipino store lista/utang note.',
    'Return ONLY valid JSON with this exact structure:',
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

  const rawText = await callGeminiRestApi({
    apiKey,
    model,
    parts: [
      { text: prompt },
      { inline_data: { mime_type: safeMime, data: base64Image } },
    ],
    responseMimeType: 'application/json',
  });

  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const parsed = JSON.parse(cleaned);

  return {
    type: parsed.type === 'sale' ? 'sale' : 'expense',
    amount: Math.max(0, Number(parsed.amount) || 0),
    description: String(parsed.description || 'Scanned receipt').slice(0, 300),
    category_id: String(parsed.category_id || 'Supplies'),
    date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : todayStr,
    payment_method: ['Cash', 'GCash', 'Maya', 'COD'].includes(parsed.payment_method)
      ? parsed.payment_method
      : 'Cash',
    is_utang: Boolean(parsed.is_utang),
    customer_name: String(parsed.customer_name || '').slice(0, 120),
    items: Array.isArray(parsed.items) ? parsed.items.slice(0, 30) : [],
  };
}
