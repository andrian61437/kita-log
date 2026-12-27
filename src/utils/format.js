import { useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';

export const useFormat = () => {
  const { activeBusinessId, businesses = [], settings } = useAuth();
  const activeBiz = businesses.find((b) => b.id === activeBusinessId);
  const dateFormat = activeBiz?.date_format || settings?.date_format || 'MM/DD/YYYY';
  const currencySymbol = settings?.currency_symbol || activeBiz?.currency_symbol || '₱';

  const formatCurrency = useCallback(
    (amount) => {
      const num = Number(amount);
      if (Number.isNaN(num)) return `${currencySymbol}0.00`;
      const sign = num < 0 ? '-' : '';
      return `${sign}${currencySymbol}${Math.abs(num).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    },
    [currencySymbol]
  );

  const formatDate = useCallback(
    (dateStr) => {
      if (!dateStr) return '';
      const datePart = String(dateStr).split('T')[0];
      const parts = datePart.split('-');
      if (parts.length !== 3) return dateStr;
      const [year, month, day] = parts;
      switch (dateFormat) {
        case 'DD/MM/YYYY':
          return `${day}/${month}/${year}`;
        case 'YYYY-MM-DD':
          return datePart;
        default:
          return `${month}/${day}/${year}`;
      }
    },
    [dateFormat]
  );

  const formatRelativeTime = useCallback(
    (timestamp) => {
      if (!timestamp) return '';
      const now = new Date();
      const then = new Date(timestamp);
      const diffMs = now - then;
      const diffSec = Math.floor(diffMs / 1000);
      const diffMin = Math.floor(diffSec / 60);
      const diffHour = Math.floor(diffMin / 60);
      const diffDay = Math.floor(diffHour / 24);

      if (diffSec < 60) return 'Just now';
      if (diffMin < 60) return `${diffMin}m ago`;
      if (diffHour < 24) return `${diffHour}h ago`;
      if (diffDay < 7) return `${diffDay}d ago`;
      return formatDate(timestamp);
    },
    [formatDate]
  );

  return useMemo(
    () => ({ formatCurrency, formatDate, formatRelativeTime, currencySymbol, dateFormat }),
    [formatCurrency, formatDate, formatRelativeTime, currencySymbol, dateFormat]
  );
};
