import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../styles/designSystem';
import { clampDay, getDaysInMonth } from '../utils/dateUtils';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parseDateParts(selectedDate) {
  const now = new Date();
  if (!selectedDate || typeof selectedDate !== 'string') {
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }
  const parts = selectedDate.split('-');
  const year = parseInt(parts[0], 10) || now.getFullYear();
  const month = Math.max(1, Math.min(12, parseInt(parts[1], 10) || now.getMonth() + 1));
  const day = clampDay(year, month, parseInt(parts[2], 10) || now.getDate());
  return { year, month, day };
}

const DatePickerModal = ({ visible, onClose, selectedDate, onSelect }) => {
  const initial = parseDateParts(selectedDate);
  const [year, setYear] = useState(initial.year);
  const [month, setMonth] = useState(initial.month);
  const [day, setDay] = useState(initial.day);

  useEffect(() => {
    if (visible) {
      const parsed = parseDateParts(selectedDate);
      setYear(parsed.year);
      setMonth(parsed.month);
      setDay(parsed.day);
    }
  }, [visible, selectedDate]);

  const daysInMonth = getDaysInMonth(year, month);

  const changeYear = (nextYear) => {
    setYear(nextYear);
    setDay((prevDay) => clampDay(nextYear, month, prevDay));
  };

  const changeMonth = (nextMonth) => {
    setMonth(nextMonth);
    setDay((prevDay) => clampDay(year, nextMonth, prevDay));
  };

  const handleSelect = () => {
    const validDay = clampDay(year, month, day);
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(validDay).padStart(2, '0')}`;
    onSelect(dateStr);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>Select Date</Text>
          <View style={styles.selectorRow}>
            <TouchableOpacity style={styles.arrowBtn} onPress={() => changeYear(year - 1)}>
              <Ionicons name="chevron-back" size={20} color={t.colors.primary} />
            </TouchableOpacity>
            <Text style={styles.yearText}>{year}</Text>
            <TouchableOpacity style={styles.arrowBtn} onPress={() => changeYear(year + 1)}>
              <Ionicons name="chevron-forward" size={20} color={t.colors.primary} />
            </TouchableOpacity>
          </View>
          <View style={styles.selectorRow}>
            <TouchableOpacity style={styles.arrowBtn} onPress={() => changeMonth(month === 1 ? 12 : month - 1)}>
              <Ionicons name="chevron-back" size={20} color={t.colors.primary} />
            </TouchableOpacity>
            <Text style={styles.monthText}>{MONTH_NAMES[month - 1]}</Text>
            <TouchableOpacity style={styles.arrowBtn} onPress={() => changeMonth(month === 12 ? 1 : month + 1)}>
              <Ionicons name="chevron-forward" size={20} color={t.colors.primary} />
            </TouchableOpacity>
          </View>
          <View style={styles.daysGrid}>
            {[...Array(daysInMonth)].map((_, i) => {
              const d = i + 1;
              const isSelected = d === day;
              return (
                <TouchableOpacity
                  key={d}
                  style={[styles.dayBtn, isSelected && styles.dayBtnSelected]}
                  onPress={() => setDay(d)}
                >
                  <Text style={[styles.dayText, isSelected && styles.dayTextSelected]}>{d}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.saveBtn} onPress={handleSelect}>
              <Text style={styles.saveText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: t.colors.overlay },
  card: { width: '85%', backgroundColor: t.colors.surface, borderRadius: 20, padding: 20, ...t.shadows.xl },
  title: { fontSize: 18, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark, textAlign: 'center', marginBottom: 16 },
  selectorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  arrowBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: t.colors.background, justifyContent: 'center', alignItems: 'center' },
  yearText: { fontSize: 20, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  monthText: { fontSize: 18, fontFamily: t.typography.bodySemiBold, fontWeight: '600', color: t.colors.dark },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginBottom: 16 },
  dayBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: t.colors.background, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: t.colors.border },
  dayBtnSelected: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  dayText: { fontSize: 14, fontFamily: t.typography.bodyMedium, color: t.colors.dark },
  dayTextSelected: { color: t.colors.white },
  buttonRow: { flexDirection: 'row', gap: 12 },
  cancelBtn: { flex: 1, backgroundColor: t.colors.background, borderRadius: t.radius.button, paddingVertical: 14, alignItems: 'center' },
  cancelText: { fontSize: 16, fontFamily: t.typography.bodySemiBold, color: t.colors.medium },
  saveBtn: { flex: 1, backgroundColor: t.colors.primary, borderRadius: t.radius.button, paddingVertical: 14, alignItems: 'center' },
  saveText: { fontSize: 16, fontFamily: t.typography.bodySemiBold, color: t.colors.white },
});

export default DatePickerModal;
