import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getLocalDateString,
  getDaysInMonth,
  clampDay,
  calculateNextDueDate,
} from '../src/utils/dateUtils.js';
import {
  getSaleCollectionBreakdown,
  computeWalletBreakdown,
  computeProfitAndProductAnalytics,
} from '../src/utils/analyticsUtils.js';

function loadExportEscapers() {
  const src = fs.readFileSync(path.resolve('src/utils/exportUtils.js'), 'utf8');
  assert.match(src, /export function escapeHtml/);
  assert.match(src, /export function escapeCsvCell/);
  assert.match(src, /export function toCsvRow/);

  const pureModuleSource = src
    .split('\n')
    .filter((line) => !line.startsWith('import '))
    .join('\n')
    .split('export async function exportTextFile')[0]
    .replace(/export function /g, 'function ') +
    '\nreturn { escapeHtml, escapeCsvCell, toCsvRow };';

  return new Function(pureModuleSource)();
}

test('dateUtils: getLocalDateString avoids UTC shift at local midnight', () => {
  const localMidnight = new Date(2026, 11, 1, 0, 0, 0);
  assert.equal(getLocalDateString(localMidnight), '2026-12-01');
});

test('dateUtils: clampDay clamps 31st properly in February (leap and non-leap years)', () => {
  assert.equal(getDaysInMonth(2026, 2), 28);
  assert.equal(clampDay(2026, 2, 31), 28);
  assert.equal(getDaysInMonth(2028, 2), 29);
  assert.equal(clampDay(2028, 2, 31), 29);
  assert.equal(clampDay(2026, 4, 31), 30);
  assert.equal(clampDay(2026, 1, -5), 1);
});

test('dateUtils: calculateNextDueDate handles monthly clamping and includeCurrentPeriod', () => {
  const dec5 = new Date(2026, 11, 5, 10, 0, 0);
  assert.equal(calculateNextDueDate('monthly', 15, dec5, true), '2026-12-15');
  const dec20 = new Date(2026, 11, 20, 10, 0, 0);
  assert.equal(calculateNextDueDate('monthly', 15, dec20, true), '2027-01-15');
  const jan31 = new Date(2026, 0, 31, 6, 0, 0);
  assert.equal(calculateNextDueDate('monthly', 31, jan31, false), '2026-02-28');
  assert.equal(calculateNextDueDate('weekly', 1, jan31, false), '2026-02-07');
  assert.equal(calculateNextDueDate('daily', 1, jan31, false), '2026-02-01');
});

test('exportUtils: escapeHtml neutralizes XSS vectors', () => {
  const { escapeHtml } = loadExportEscapers();
  assert.equal(
    escapeHtml('<script>alert("xss")</script> & \'store\''),
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;store&#39;'
  );
  assert.equal(escapeHtml(null), '');
});

test('exportUtils: escapeCsvCell escapes quotes and neutralizes formula injection', () => {
  const { escapeCsvCell, toCsvRow } = loadExportEscapers();
  assert.equal(escapeCsvCell('=CMD|\' /C calc\'!A0'), '\'=CMD|\' /C calc\'!A0');
  assert.equal(escapeCsvCell('@SUM(A1:A10)'), '\'@SUM(A1:A10)');
  assert.equal(escapeCsvCell(-250), '-250');
  assert.equal(escapeCsvCell('Snack "Jumbo", 100g'), '"Snack ""Jumbo"", 100g"');
  assert.equal(
    toCsvRow(['2026-12-14', 'sale', '+HYPERLINK("http://evil")', 150]),
    '2026-12-14,sale,"\'+HYPERLINK(""http://evil"")",150'
  );
});

test('analyticsUtils: Lista/Utang collection breakdown & multi-wallet partial payments', () => {
  const unpaidSale = {
    type: 'sale',
    amount: 500,
    is_utang: true,
    payment_status: 'unpaid',
    amount_paid: 0,
    balance_due: 500,
    payment_method: 'Cash',
    payment_history: [],
  };
  const b1 = getSaleCollectionBreakdown(unpaidSale);
  assert.equal(b1.collected, 0);
  assert.equal(b1.balanceDue, 500);
  assert.equal(b1.status, 'unpaid');

  // Customer pays 200 Cash initially, then 150 via GCash later
  const partialSale = {
    type: 'sale',
    amount: 500,
    is_utang: true,
    payment_status: 'partial',
    amount_paid: 350,
    balance_due: 150,
    payment_method: 'Cash',
    payment_history: [
      { amount: 200, method: 'Cash' },
      { amount: 150, method: 'GCash' },
    ],
  };
  const gcashExpense = {
    type: 'expense',
    amount: 50,
    payment_method: 'GCash',
  };

  const wallets = computeWalletBreakdown([unpaidSale, partialSale, gcashExpense]);
  assert.equal(wallets.Cash.net, 200);
  assert.equal(wallets.GCash.inflows, 150);
  assert.equal(wallets.GCash.outflows, 50);
  assert.equal(wallets.GCash.net, 100);
});

test('analyticsUtils: COGS, Gross Margin %, Best-Sellers, Slow-Movers, and Restock non-double-count', () => {
  const inventory = [
    { id: 'i1', item_name: 'Pancit Canton', cost_price: 10, selling_price: 15, current_stock: 80, unit: 'pcs' },
    { id: 'i2', item_name: 'Winter Coat', cost_price: 200, selling_price: 450, current_stock: 5, unit: 'pcs' },
  ];
  const transactions = [
    {
      type: 'sale',
      amount: 150,
      payment_status: 'paid',
      items: [{ item_id: 'i1', name: 'Pancit Canton', quantity: 10, price: 15, cost_price: 10 }],
    },
    {
      // Restock purchase should NOT be subtracted again from accrual netProfit (COGS already counted)
      type: 'expense',
      amount: 300,
      category_id: 'Supplies',
      restock_item_id: 'i1',
    },
    {
      // Operating expense (electricity) SHOULD be subtracted from Gross Profit
      type: 'expense',
      amount: 20,
      category_id: 'Rent & Utilities',
    },
  ];

  const report = computeProfitAndProductAnalytics(transactions, inventory);
  assert.equal(report.grossRevenue, 150);
  assert.equal(report.totalCogs, 100);
  assert.equal(report.grossProfit, 50);
  assert.equal(report.grossMarginPct, 33.3);
  assert.equal(report.operatingExpenses, 20);
  assert.equal(report.restockExpenses, 300);
  assert.equal(report.netProfit, 30); // 50 gross profit - 20 operating expense
  assert.equal(report.topSellers.length, 1);
  assert.equal(report.topSellers[0].name, 'Pancit Canton');
  assert.equal(report.topSellers[0].profit, 50);
  assert.equal(report.slowMovers.length, 1);
  assert.equal(report.slowMovers[0].name, 'Winter Coat');
  assert.equal(report.slowMovers[0].tiedCapital, 1000);
});

test('syncService & security rules: queue ID integrity and new utang/restock fields permitted', () => {
  const syncSrc = fs.readFileSync(path.resolve('src/services/syncService.js'), 'utf8');
  assert.match(syncSrc, /queueId:/);
  assert.doesNotMatch(syncSrc, /\.\.\.operation,\s*id:\s*Date\.now\(\)/);

  const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.match(rules, /'payment_method'/);
  assert.match(rules, /'balance_due'/);
  assert.match(rules, /'restock_item_id'/);
  assert.match(rules, /'total_cost'/);
});
