import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, StatusBar, TouchableOpacity,
  Dimensions, ActivityIndicator,
} from 'react-native';
import { PieChart } from 'react-native-chart-kit';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { getDocuments } from '../services/firestoreService';
import { t } from '../styles/designSystem';
import Toast from '../components/Toast';
import CustomLineChart from '../components/CustomLineChart';
import { useFormat } from '../utils/format';
import { getLocalDateString, getMonthStartString } from '../utils/dateUtils';
import {
  escapeHtml,
  exportOrPrintHtml,
  exportTextFile,
  toCsvRow,
} from '../utils/exportUtils';

const screenWidth = Dimensions.get('window').width - 32;

const ReportsScreen = ({ onClose }) => {
  const { user, activeBusinessId, businesses } = useAuth();
  const { formatCurrency, formatDate } = useFormat();
  const [period, setPeriod] = useState('thisMonth');
  const [stats, setStats] = useState({ sales: 0, expenses: 0, count: 0 });
  const [dailyData, setDailyData] = useState({ labels: [], sales: [], expenses: [] });
  const [categoryData, setCategoryData] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '', type: 'success' });

  const showToast = (msg, type = 'success') => setToast({ visible: true, message: msg, type });

  const getDateRange = useCallback(() => {
    const now = new Date();
    const end = getLocalDateString(now);
    if (period === 'today') {
      return { start: end, end };
    }
    if (period === 'thisWeek') {
      const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
      return { start: getLocalDateString(weekStart), end };
    }
    return { start: getMonthStartString(now), end };
  }, [period]);

  const fetchReports = useCallback(async () => {
    if (!user || !activeBusinessId) return;
    setLoading(true);
    try {
      const { start, end } = getDateRange();
      const docs = await getDocuments(
        'transactions',
        [
          { field: 'business_id', operator: '==', value: activeBusinessId },
          { field: 'date', operator: '>=', value: start },
          { field: 'date', operator: '<=', value: end },
        ],
        { orderByField: 'date', orderDirection: 'desc' }
      );

      let sales = 0;
      let expenses = 0;
      const dMap = {};
      const cMap = {};

      docs.forEach((d) => {
        const amt = Number(d.amount) || 0;
        if (d.type === 'sale') sales += amt;
        else expenses += amt;

        const dayLabel = d.date ? String(d.date).substring(5) : '';
        if (dayLabel) {
          if (!dMap[dayLabel]) dMap[dayLabel] = { sales: 0, expenses: 0 };
          if (d.type === 'sale') dMap[dayLabel].sales += amt;
          else dMap[dayLabel].expenses += amt;
        }
        if (d.type === 'expense') {
          const catKey = d.category_id || d.description || 'Other';
          cMap[catKey] = (cMap[catKey] || 0) + amt;
        }
      });

      const sDays = Object.keys(dMap).sort();
      setStats({ sales, expenses, count: docs.length });
      setDailyData({
        labels: sDays,
        sales: sDays.map((dayKey) => dMap[dayKey].sales),
        expenses: sDays.map((dayKey) => dMap[dayKey].expenses),
      });
      const palette = [
        t.colors.primary,
        t.colors.secondary,
        t.colors.success,
        t.colors.danger,
        t.colors.tertiary,
      ];
      setCategoryData(
        Object.entries(cMap)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([n, v], i) => ({
            name: n.length > 14 ? `${n.substring(0, 12)}..` : n,
            population: v,
            color: palette[i % palette.length],
            legendFontColor: t.colors.dark,
            legendFontSize: 11,
          }))
      );
      setTransactions(docs);
    } finally {
      setLoading(false);
    }
  }, [user, activeBusinessId, getDateRange]);

  useFocusEffect(
    useCallback(() => {
      fetchReports();
    }, [fetchReports])
  );

  const handleExportCSV = async () => {
    try {
      const rows = [
        toCsvRow([
          'Date',
          'Time',
          'Type',
          'Payment Method',
          'Payment Status',
          'Customer',
          'Category',
          'Description',
          'Amount',
          'Balance Due',
        ]),
        ...transactions.map((d) =>
          toCsvRow([
            d.date || '',
            d.time || '',
            d.type || '',
            d.payment_method || 'Cash',
            d.payment_status || 'paid',
            d.customer_name || '',
            d.category_id || '',
            d.description || '',
            Number(d.amount) || 0,
            Number(d.balance_due) || 0,
          ])
        ),
      ];
      const csv = rows.join('\n');
      await exportTextFile({
        filename: `kita-log-report-${period}-${getLocalDateString()}.csv`,
        content: csv,
        mimeType: 'text/csv',
        dialogTitle: 'Export CSV Report',
      });
      showToast('CSV exported', 'success');
    } catch (e) {
      console.error('CSV export error:', e);
      showToast('Export failed', 'error');
    }
  };

  const handleExportPDF = async () => {
    const businessName =
      businesses.find((b) => b.id === activeBusinessId)?.business_name || 'KITA-LOG';
    const tableRows = transactions
      .map(
        (tx) =>
          `<tr>` +
          `<td>${escapeHtml(formatDate(tx.date))}</td>` +
          `<td>${escapeHtml(tx.time || '')}</td>` +
          `<td>${escapeHtml(tx.type)}</td>` +
          `<td>${escapeHtml(tx.category_id || '—')}</td>` +
          `<td>${escapeHtml(tx.description || '')}</td>` +
          `<td style="text-align:right">${escapeHtml(formatCurrency(tx.amount))}</td>` +
          `</tr>`
      )
      .join('');

    const html = `
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; color: #0F172A; }
            h1 { color: #2563EB; margin-bottom: 8px; }
            h2 { color: #0F172A; margin-top: 20px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #E2E8F0; padding: 8px; text-align: left; font-size: 12px; }
            th { background-color: #F8FAFC; color: #757681; }
            .summary { margin-bottom: 20px; }
          </style>
        </head>
        <body>
          <h1>${escapeHtml(businessName)} - Financial Report</h1>
          <div class="summary">
            <p><strong>Period:</strong> ${escapeHtml(period)}</p>
            <p><strong>Total Sales:</strong> ${escapeHtml(formatCurrency(stats.sales))}</p>
            <p><strong>Total Expenses:</strong> ${escapeHtml(formatCurrency(stats.expenses))}</p>
            <p><strong>Net Profit:</strong> ${escapeHtml(formatCurrency(stats.sales - stats.expenses))}</p>
            <p><strong>Transaction Count:</strong> ${escapeHtml(stats.count)}</p>
          </div>
          <h2>Transactions</h2>
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Time</th><th>Type</th><th>Category</th><th>Description</th><th>Amount</th>
              </tr>
            </thead>
            <tbody>${tableRows}</tbody>
          </table>
        </body>
      </html>
    `;

    try {
      await exportOrPrintHtml(html, 'Export PDF Report');
      showToast('PDF exported', 'success');
    } catch (e) {
      console.error('PDF export error:', e);
      showToast('Export failed', 'error');
    }
  };

  const periods = [
    { key: 'today', label: 'Today' },
    { key: 'thisWeek', label: 'Week' },
    { key: 'thisMonth', label: 'Month' },
  ];
  const chartConfig = {
    backgroundColor: t.colors.surface,
    backgroundGradientFrom: t.colors.surface,
    backgroundGradientTo: t.colors.surface,
    decimalPlaces: 0,
    color: (o = 1) => `rgba(37,99,235,${o})`,
    labelColor: () => t.colors.medium,
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.surface} />
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={t.colors.dark} />
        </TouchableOpacity>
        <Text style={styles.title}>Reports</Text>
        <View style={{ width: 44 }} />
      </View>
      {loading ? (
        <ActivityIndicator size="large" color={t.colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            {periods.map((p) => (
              <TouchableOpacity
                key={p.key}
                style={[styles.chip, period === p.key && styles.chipActive]}
                onPress={() => setPeriod(p.key)}
              >
                <Text style={[styles.chipText, period === p.key && styles.chipTextActive]}>
                  {p.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={styles.statsGrid}>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Sales</Text>
              <Text style={[styles.statValue, { color: t.colors.success }]}>
                {formatCurrency(stats.sales)}
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Expenses</Text>
              <Text style={[styles.statValue, { color: t.colors.danger }]}>
                {formatCurrency(stats.expenses)}
              </Text>
            </View>
          </View>
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Daily Trend</Text>
            {dailyData.labels.length > 0 ? (
              <CustomLineChart
                labels={dailyData.labels.slice(-7)}
                sales={dailyData.sales.slice(-7)}
                expenses={dailyData.expenses.slice(-7)}
                width={Math.max(screenWidth - 48, 220)}
                height={200}
              />
            ) : (
              <Text style={styles.noData}>No transactions for this period</Text>
            )}
          </View>
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Expense Categories</Text>
            {categoryData.length > 0 ? (
              <PieChart
                data={categoryData}
                width={Math.max(screenWidth - 48, 220)}
                height={180}
                chartConfig={chartConfig}
                accessor="population"
                backgroundColor="transparent"
                paddingLeft="15"
                absolute
              />
            ) : (
              <Text style={styles.noData}>No expenses for this period</Text>
            )}
          </View>
          <View style={styles.exportRow}>
            <TouchableOpacity
              style={[styles.exportBtn, { backgroundColor: t.colors.success }]}
              onPress={handleExportCSV}
            >
              <Ionicons name="download-outline" size={18} color={t.colors.white} />
              <Text style={styles.exportText}>Export CSV</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.exportBtn, { backgroundColor: t.colors.danger }]}
              onPress={handleExportPDF}
            >
              <Ionicons name="document-outline" size={18} color={t.colors.white} />
              <Text style={styles.exportText}>Export PDF</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
      <Toast
        message={toast.message}
        visible={toast.visible}
        type={toast.type}
        onHide={() => setToast({ ...toast, visible: false })}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: t.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.colors.surface, paddingTop: 52, paddingBottom: t.spacing.md, paddingHorizontal: t.spacing.lg, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-start' },
  title: { fontSize: 18, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  scroll: { padding: t.spacing.lg, paddingBottom: 40 },
  chipRow: { marginBottom: t.spacing.xl },
  chip: { paddingHorizontal: t.spacing.xl, paddingVertical: t.spacing.sm, borderRadius: t.radius.pill, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border, marginRight: t.spacing.sm },
  chipActive: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  chipText: { fontSize: 13, fontFamily: t.typography.bodyMedium, fontWeight: '500', color: t.colors.medium },
  chipTextActive: { color: t.colors.white },
  statsGrid: { flexDirection: 'row', gap: t.spacing.md, marginBottom: t.spacing.lg },
  statBox: { flex: 1, backgroundColor: t.colors.surface, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, alignItems: 'center', ...t.shadows.sm },
  statLabel: { fontSize: 12, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  statValue: { fontSize: 18, fontFamily: t.typography.heading, fontWeight: '800', marginTop: t.spacing.xs },
  chartCard: { backgroundColor: t.colors.surface, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.lg, marginBottom: t.spacing.lg, ...t.shadows.sm, overflow: 'hidden' },
  chartTitle: { fontSize: 16, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, marginBottom: t.spacing.lg },
  noData: { textAlign: 'center', color: t.colors.medium, paddingVertical: 30 },
  exportRow: { flexDirection: 'row', gap: t.spacing.md },
  exportBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: t.spacing.sm, borderRadius: t.radius.button, paddingVertical: t.spacing.lg },
  exportText: { color: t.colors.white, fontSize: 15, fontFamily: t.typography.bodySemiBold },
});

export default ReportsScreen;
