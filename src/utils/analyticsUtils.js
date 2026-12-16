/**
 * Shared financial, Lista/Utang receivables, wallet reconciliation, and COGS/profit analytics.
 */

export const PAYMENT_METHODS = ['Cash', 'GCash', 'Maya', 'COD'];

/**
 * Resolves total sale value, collected cash, remaining balance_due, and payment_status for a transaction.
 */
export function getSaleCollectionBreakdown(tx) {
  const total = Math.max(0, Number(tx?.amount) || 0);
  if (tx?.type !== 'sale') {
    return { total, collected: 0, balanceDue: 0, status: 'paid' };
  }

  const hasExplicitBalance = tx.balance_due !== undefined && tx.balance_due !== null;
  const hasExplicitPaid = tx.amount_paid !== undefined && tx.amount_paid !== null;

  if (hasExplicitBalance) {
    const balanceDue = Math.max(0, Math.min(total, Number(tx.balance_due) || 0));
    const collected = hasExplicitPaid
      ? Math.max(0, Math.min(total, Number(tx.amount_paid) || 0))
      : Math.max(0, total - balanceDue);
    const status = balanceDue <= 0.005 ? 'paid' : collected > 0 ? 'partial' : 'unpaid';
    return { total, collected, balanceDue: balanceDue <= 0.005 ? 0 : balanceDue, status };
  }

  if (hasExplicitPaid) {
    const collected = Math.max(0, Math.min(total, Number(tx.amount_paid) || 0));
    const balanceDue = Math.max(0, total - collected);
    const status = balanceDue <= 0.005 ? 'paid' : collected > 0 ? 'partial' : 'unpaid';
    return { total, collected, balanceDue: balanceDue <= 0.005 ? 0 : balanceDue, status };
  }

  if (tx.payment_status === 'unpaid' || tx.is_utang) {
    return { total, collected: 0, balanceDue: total, status: 'unpaid' };
  }

  return { total, collected: total, balanceDue: 0, status: 'paid' };
}

/**
 * Computes net collected wallet balances per payment method (Cash, GCash, Maya, COD).
 * Uses `payment_history` entries when present so partial utang payments recorded via GCash
 * credit GCash rather than Cash.
 */
export function computeWalletBreakdown(transactions = []) {
  const wallets = {
    Cash: { inflows: 0, outflows: 0, net: 0 },
    GCash: { inflows: 0, outflows: 0, net: 0 },
    Maya: { inflows: 0, outflows: 0, net: 0 },
    COD: { inflows: 0, outflows: 0, net: 0 },
  };

  const normalizeMethod = (m) => (PAYMENT_METHODS.includes(m) ? m : 'Cash');

  for (const tx of transactions) {
    if (!tx) continue;
    const defaultMethod = normalizeMethod(tx.payment_method);

    if (tx.type === 'sale') {
      const history = Array.isArray(tx.payment_history) ? tx.payment_history : [];
      if (history.length > 0) {
        for (const entry of history) {
          const amt = Math.max(0, Number(entry?.amount) || 0);
          const m = normalizeMethod(entry?.method || defaultMethod);
          wallets[m].inflows += amt;
        }
      } else {
        const { collected } = getSaleCollectionBreakdown(tx);
        wallets[defaultMethod].inflows += collected;
      }
    } else if (tx.type === 'expense') {
      const amt = Math.max(0, Number(tx.amount) || 0);
      wallets[defaultMethod].outflows += amt;
    }
  }

  for (const method of PAYMENT_METHODS) {
    wallets[method].net = wallets[method].inflows - wallets[method].outflows;
  }

  return wallets;
}

/**
 * Computes COGS, Gross Profit, Gross Margin %, Operating Expenses, Net Profit,
 * Top 5 Best-Sellers, and Slow-Moving / Dead Stock items.
 */
export function computeProfitAndProductAnalytics(transactions = [], inventoryItems = []) {
  const invCostMap = new Map(
    inventoryItems.map((item) => [item.id, Math.max(0, Number(item.cost_price) || 0)])
  );

  let grossRevenue = 0;
  let collectedRevenue = 0;
  let uncollectedUtang = 0;
  let totalCogs = 0;
  let operatingExpenses = 0;
  let restockExpenses = 0;

  const productStatsMap = new Map();

  for (const tx of transactions) {
    if (!tx) continue;
    const amt = Math.max(0, Number(tx.amount) || 0);

    if (tx.type === 'sale') {
      grossRevenue += amt;
      const { collected, balanceDue } = getSaleCollectionBreakdown(tx);
      collectedRevenue += collected;
      uncollectedUtang += balanceDue;

      let txCost = 0;
      const items = Array.isArray(tx.items) ? tx.items : [];
      if (items.length > 0) {
        for (const sold of items) {
          const qty = Math.max(0, Number(sold.quantity) || 0);
          const unitPrice = Math.max(0, Number(sold.price) || 0);
          const unitCost =
            sold.cost_price !== undefined && sold.cost_price !== null
              ? Math.max(0, Number(sold.cost_price) || 0)
              : invCostMap.get(sold.item_id) || 0;

          const itemRev = unitPrice * qty;
          const itemCost = unitCost * qty;
          txCost += itemCost;

          const key = sold.item_id || sold.name || 'unknown';
          const prev = productStatsMap.get(key) || {
            item_id: sold.item_id || null,
            name: sold.name || 'Item',
            unitsSold: 0,
            revenue: 0,
            cost: 0,
            profit: 0,
          };
          prev.unitsSold += qty;
          prev.revenue += itemRev;
          prev.cost += itemCost;
          prev.profit = prev.revenue - prev.cost;
          productStatsMap.set(key, prev);
        }
      } else if (tx.total_cost !== undefined && tx.total_cost !== null) {
        txCost = Math.max(0, Number(tx.total_cost) || 0);
      }

      totalCogs += txCost;
    } else if (tx.type === 'expense') {
      if (tx.restock_item_id) {
        restockExpenses += amt;
      } else {
        operatingExpenses += amt;
      }
    }
  }

  const grossProfit = grossRevenue - totalCogs;
  const grossMarginPct =
    grossRevenue > 0 ? Math.round((grossProfit / grossRevenue) * 1000) / 10 : 0;
  // Avoid double-subtracting restock purchases when COGS is already tracked on sold items;
  // also expose cashFlowNet (collectedRevenue - all expenses) for cash-basis clarity.
  const totalExpenses = operatingExpenses + restockExpenses;
  const netProfit = grossProfit - operatingExpenses;
  const cashFlowNet = collectedRevenue - totalExpenses;

  const topSellers = Array.from(productStatsMap.values())
    .sort((a, b) => b.profit - a.profit || b.unitsSold - a.unitsSold)
    .slice(0, 5);

  const soldIds = new Set(
    Array.from(productStatsMap.values())
      .map((p) => p.item_id)
      .filter(Boolean)
  );
  const soldNames = new Set(
    Array.from(productStatsMap.values()).map((p) => (p.name || '').toLowerCase())
  );

  const slowMovers = inventoryItems
    .filter(
      (item) =>
        Number(item.current_stock) > 0 &&
        !soldIds.has(item.id) &&
        !soldNames.has((item.item_name || '').toLowerCase())
    )
    .map((item) => ({
      id: item.id,
      name: item.item_name,
      stock: Number(item.current_stock) || 0,
      unit: item.unit || 'pcs',
      tiedCapital: (Number(item.current_stock) || 0) * (Number(item.cost_price) || 0),
    }))
    .sort((a, b) => b.tiedCapital - a.tiedCapital)
    .slice(0, 5);

  return {
    grossRevenue,
    collectedRevenue,
    uncollectedUtang,
    totalCogs,
    grossProfit,
    grossMarginPct,
    operatingExpenses,
    restockExpenses,
    totalExpenses,
    netProfit,
    cashFlowNet,
    topSellers,
    slowMovers,
  };
}
