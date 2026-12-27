export const FREE_MAX_BUSINESSES = 2;
export const FREE_MONTHLY_AI_LIMIT = 5;
export const PRO_MONTHLY_PRICE_PHP = 199;
export const BILLING_PROVIDERS = ['GCash', 'Maya'];

/**
 * Returns local calendar month key 'YYYY-MM' so monthly AI quotas reset cleanly at local month boundaries.
 */
export function getYearMonthKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Normalizes Philippine mobile numbers (+639XXXXXXXXX, 639XXXXXXXXX, 09XXXXXXXXX) -> '09XXXXXXXXX'.
 * Returns '' if invalid.
 */
export function normalizePhMobile(input) {
  if (!input) return '';
  const digits = String(input).replace(/[^\d+]/g, '');
  if (/^09\d{9}$/.test(digits)) return digits;
  if (/^\+639\d{9}$/.test(digits)) return `0${digits.slice(3)}`;
  if (/^639\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  return '';
}

export function isValidPhMobile(input) {
  return Boolean(normalizePhMobile(input));
}

export function maskPhMobile(input) {
  const normalized = normalizePhMobile(input);
  if (!normalized) return '09•• ••• ••••';
  return `${normalized.slice(0, 4)} ••• ${normalized.slice(7)}`;
}

/**
 * Generates a realistic e-wallet receipt reference, e.g. 'GCASH-20261227-482910' or 'MAYA-20261227-739104'.
 */
export function generatePaymentReference(provider = 'GCash', now = new Date(), rand = Math.random) {
  const prefix = String(provider || 'GCash').toUpperCase() === 'MAYA' ? 'MAYA' : 'GCASH';
  const d = now instanceof Date ? now : new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const suffix = String(Math.floor(100000 + rand() * 900000)).slice(0, 6);
  return `${prefix}-${y}${m}${day}-${suffix}`;
}

export function calculateRenewalDateIso(now = new Date(), days = 30) {
  const d = now instanceof Date ? new Date(now.getTime()) : new Date(now);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function formatPlanDate(isoOrDate) {
  if (!isoOrDate) return '—';
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '—';
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/**
 * Evaluates monthly AI quota for Free (5/mo) vs Pro (Unlimited).
 */
export function evaluateAiQuota({ unlocked = false, usageRecord = null, now = new Date() } = {}) {
  const monthKey = getYearMonthKey(now);
  const rawCount =
    usageRecord && usageRecord.month === monthKey
      ? Math.max(0, Math.floor(Number(usageRecord.count) || 0))
      : 0;

  if (unlocked) {
    return {
      allowed: true,
      unlocked: true,
      monthKey,
      used: rawCount,
      limit: null,
      remaining: Infinity,
    };
  }

  const remaining = Math.max(0, FREE_MONTHLY_AI_LIMIT - rawCount);
  return {
    allowed: rawCount < FREE_MONTHLY_AI_LIMIT,
    unlocked: false,
    monthKey,
    used: rawCount,
    limit: FREE_MONTHLY_AI_LIMIT,
    remaining,
  };
}

/**
 * Evaluates shop creation quota for Free (up to 2 shops) vs Pro (Unlimited).
 */
export function evaluateBusinessQuota({ unlocked = false, currentCount = 0 } = {}) {
  const used = Math.max(0, Math.floor(Number(currentCount) || 0));
  if (unlocked) {
    return {
      allowed: true,
      unlocked: true,
      used,
      limit: null,
      remaining: Infinity,
    };
  }
  const remaining = Math.max(0, FREE_MAX_BUSINESSES - used);
  return {
    allowed: used < FREE_MAX_BUSINESSES,
    unlocked: false,
    used,
    limit: FREE_MAX_BUSINESSES,
    remaining,
  };
}

/**
 * Builds structured receipt & renewal metadata for a Pro subscription checkout.
 */
export function createSubscriptionReceipt({
  provider = 'GCash',
  mobile = '09171234567',
  now = new Date(),
  reference = null,
} = {}) {
  const cleanProvider = BILLING_PROVIDERS.includes(provider) ? provider : 'GCash';
  const d = now instanceof Date ? now : new Date(now);
  const ref = reference || generatePaymentReference(cleanProvider, d);
  return {
    plan: 'pro',
    price_php: PRO_MONTHLY_PRICE_PHP,
    billing_cycle: 'monthly',
    provider: cleanProvider,
    masked_mobile: maskPhMobile(mobile),
    reference: ref,
    activated_at: d.toISOString(),
    renews_at: calculateRenewalDateIso(d, 30),
  };
}

/**
 * Builds the 1-tap MSME referral message for Facebook groups, Messenger, SMS, or Viber.
 */
export function buildReferralShareMessage({
  storeName = '',
  appUrl = 'https://kita-log.web.app',
} = {}) {
  const intro = storeName
    ? `We use KITA-LOG at ${storeName} to track daily sales, stock, and customer utang!`
    : 'Try KITA-LOG to track your daily store sales, stock, and customer utang in one app!';
  return `${intro} Free forever for up to 2 shops (works offline too): ${appUrl}`;
}
