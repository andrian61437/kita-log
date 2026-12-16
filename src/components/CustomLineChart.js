import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Line, Path, Circle, Text as SvgText, Defs, LinearGradient, Stop } from 'react-native-svg';
import { t } from '../styles/designSystem';

const CustomLineChart = ({ labels = [], sales = [], expenses = [], width = 300, height = 220 }) => {
  const safeLabels = labels.length > 0 ? labels : ['—'];
  const safeSales = sales.length > 0 ? sales.map((n) => Number(n) || 0) : [0];
  const safeExpenses = expenses.length > 0 ? expenses.map((n) => Number(n) || 0) : [0];

  const padding = { top: 20, right: 20, bottom: 40, left: 50 };
  const chartWidth = Math.max(width - padding.left - padding.right, 40);
  const chartHeight = Math.max(height - padding.top - padding.bottom, 40);
  const maxValue = Math.max(...safeSales, ...safeExpenses, 1);
  const minValue = 0;
  const range = maxValue - minValue || 1;

  const getX = (index) => {
    if (safeLabels.length <= 1) return padding.left + chartWidth / 2;
    return padding.left + (index * chartWidth) / (safeLabels.length - 1);
  };
  const getY = (value) => padding.top + chartHeight - ((value - minValue) / range) * chartHeight;

  const salesCoords = safeSales.map((v, i) => ({ x: getX(i), y: getY(v) }));
  const expensesCoords = safeExpenses.map((v, i) => ({ x: getX(i), y: getY(v) }));

  const buildLinePath = (coords) =>
    coords.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x},${pt.y}`).join(' ');

  const salesPath = buildLinePath(salesCoords);
  const expensesPath = buildLinePath(expensesCoords);
  const baselineY = padding.top + chartHeight;

  return (
    <View style={styles.container}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={t.colors.success} stopOpacity="0.2" />
            <Stop offset="1" stopColor={t.colors.success} stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="expensesGradient" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={t.colors.danger} stopOpacity="0.2" />
            <Stop offset="1" stopColor={t.colors.danger} stopOpacity="0" />
          </LinearGradient>
        </Defs>

        {/* Horizontal grid lines & Y-axis labels (top = maxValue, bottom = minValue) */}
        {[0, 1, 2, 3].map((i) => {
          const y = padding.top + (i * chartHeight) / 3;
          const value = Math.round(maxValue - (range * i) / 3);
          return (
            <React.Fragment key={`grid-row-${i}`}>
              <Line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                stroke={t.colors.border}
                strokeDasharray="4,4"
                strokeWidth={1}
              />
              <SvgText
                x={padding.left - 10}
                y={y + 4}
                fontSize={10}
                fill={t.colors.medium}
                textAnchor="end"
              >
                {value}
              </SvgText>
            </React.Fragment>
          );
        })}

        {/* X-axis labels */}
        {safeLabels.map((label, i) => (
          <SvgText
            key={`x-${i}`}
            x={getX(i)}
            y={height - 10}
            fontSize={10}
            fill={t.colors.medium}
            textAnchor="middle"
          >
            {label}
          </SvgText>
        ))}

        {/* Sales line and area */}
        {salesCoords.length > 1 && (
          <Path
            d={`${salesPath} L${salesCoords[salesCoords.length - 1].x},${baselineY} L${salesCoords[0].x},${baselineY} Z`}
            fill="url(#salesGradient)"
            stroke="none"
          />
        )}
        {salesCoords.length > 1 && (
          <Path d={salesPath} stroke={t.colors.success} strokeWidth={2} fill="none" />
        )}
        {salesCoords.map((pt, i) => (
          <Circle key={`sales-dot-${i}`} cx={pt.x} cy={pt.y} r={3.5} fill={t.colors.success} />
        ))}

        {/* Expenses line and area */}
        {expensesCoords.length > 1 && (
          <Path
            d={`${expensesPath} L${expensesCoords[expensesCoords.length - 1].x},${baselineY} L${expensesCoords[0].x},${baselineY} Z`}
            fill="url(#expensesGradient)"
            stroke="none"
          />
        )}
        {expensesCoords.length > 1 && (
          <Path d={expensesPath} stroke={t.colors.danger} strokeWidth={2} fill="none" />
        )}
        {expensesCoords.map((pt, i) => (
          <Circle key={`expenses-dot-${i}`} cx={pt.x} cy={pt.y} r={3.5} fill={t.colors.danger} />
        ))}
      </Svg>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: t.colors.success }]} />
          <Text style={styles.legendText}>Revenue</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: t.colors.danger }]} />
          <Text style={styles.legendText}>Expenses</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { width: '100%', alignItems: 'center' },
  legend: { flexDirection: 'row', gap: 16, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, fontFamily: t.typography.body, color: t.colors.medium },
});

export default CustomLineChart;
