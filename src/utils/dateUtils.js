/**
 * Local-timezone safe date & time utilities (avoids UTC .toISOString() off-by-one shifts in UTC+8).
 */

export function getLocalDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalTimeString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '00:00';
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function getCurrentMonthString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getMonthStartString(date = new Date()) {
  return `${getCurrentMonthString(date)}-01`;
}

export function getDaysInMonth(year, month1Based) {
  return new Date(year, month1Based, 0).getDate();
}

export function clampDay(year, month1Based, day) {
  const parsed = parseInt(day, 10);
  const safeDay = Number.isNaN(parsed) ? 1 : parsed;
  return Math.max(1, Math.min(safeDay, getDaysInMonth(year, month1Based)));
}

/**
 * Calculates the next due date (YYYY-MM-DD) for a recurring transaction.
 * - When includeCurrentPeriod is true (creating a new recurring item), schedules within the
 *   current month/year if the target day has not yet passed today.
 * - Clamps dayOfMonth to the target month's length (e.g., Jan 31 -> Feb 28/29).
 */
export function calculateNextDueDate(frequency, dayOfMonth = 1, fromDate = new Date(), includeCurrentPeriod = false) {
  const base = fromDate instanceof Date ? new Date(fromDate) : new Date(fromDate);
  const year = base.getFullYear();
  const month1Based = base.getMonth() + 1;
  const todayDay = base.getDate();

  if (frequency === 'monthly') {
    const thisMonthDay = clampDay(year, month1Based, dayOfMonth);
    if (includeCurrentPeriod && thisMonthDay >= todayDay) {
      return getLocalDateString(new Date(year, month1Based - 1, thisMonthDay));
    }
    const nextMonthDate = new Date(year, month1Based, 1);
    const nextYear = nextMonthDate.getFullYear();
    const nextMonth1Based = nextMonthDate.getMonth() + 1;
    const clamped = clampDay(nextYear, nextMonth1Based, dayOfMonth);
    return getLocalDateString(new Date(nextYear, nextMonth1Based - 1, clamped));
  }

  if (frequency === 'yearly') {
    const thisYearDay = clampDay(year, month1Based, dayOfMonth);
    if (includeCurrentPeriod && thisYearDay >= todayDay) {
      return getLocalDateString(new Date(year, month1Based - 1, thisYearDay));
    }
    const nextYear = year + 1;
    const clamped = clampDay(nextYear, month1Based, dayOfMonth);
    return getLocalDateString(new Date(nextYear, month1Based - 1, clamped));
  }

  if (frequency === 'weekly') {
    const next = new Date(year, month1Based - 1, todayDay + 7);
    return getLocalDateString(next);
  }

  // daily (default)
  const next = new Date(year, month1Based - 1, todayDay + 1);
  return getLocalDateString(next);
}
