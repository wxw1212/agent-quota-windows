import type { AppLanguage, ClockStyle, MeterMode, ResetTimeFormat } from './types';

export function resolveIsChinese(lang: AppLanguage, systemLocale?: string): boolean {
  if (lang === 'zh') return true;
  if (lang === 'en') return false;
  const loc = (systemLocale || (typeof navigator !== 'undefined' ? navigator.language : 'zh-CN')).toLowerCase();
  return loc.startsWith('zh');
}

export function t(isZh: boolean, en: string, zh: string): string {
  return isZh ? zh : en;
}

export const CURRENCIES: Array<{ code: string; symbol: string; nameEn: string; nameZh: string }> = [
  { code: 'USD', symbol: '$', nameEn: 'US Dollar', nameZh: '美元' },
  { code: 'CNY', symbol: '¥', nameEn: 'Chinese Yuan', nameZh: '人民币' },
  { code: 'EUR', symbol: '€', nameEn: 'Euro', nameZh: '欧元' },
  { code: 'GBP', symbol: '£', nameEn: 'British Pound', nameZh: '英镑' },
  { code: 'JPY', symbol: '¥', nameEn: 'Japanese Yen', nameZh: '日元' },
  { code: 'HKD', symbol: 'HK$', nameEn: 'Hong Kong Dollar', nameZh: '港币' },
  { code: 'TWD', symbol: 'NT$', nameEn: 'Taiwan Dollar', nameZh: '新台币' },
  { code: 'KRW', symbol: '₩', nameEn: 'Korean Won', nameZh: '韩元' },
  { code: 'SGD', symbol: 'S$', nameEn: 'Singapore Dollar', nameZh: '新加坡元' },
  { code: 'CAD', symbol: 'C$', nameEn: 'Canadian Dollar', nameZh: '加元' },
  { code: 'AUD', symbol: 'A$', nameEn: 'Australian Dollar', nameZh: '澳元' },
];

export const DEFAULT_CURRENCY_RATES: Record<string, number> = {
  USD: 1,
  CNY: 7.25,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 152,
  HKD: 7.78,
  TWD: 32.2,
  KRW: 1380,
  SGD: 1.34,
  CAD: 1.39,
  AUD: 1.53,
};

export function currencySymbol(code: string): string {
  return CURRENCIES.find((c) => c.code === code.toUpperCase())?.symbol ?? `${code} `;
}

export function formatMoney(
  usd: number,
  currency = 'USD',
  rates: Record<string, number> = DEFAULT_CURRENCY_RATES,
  compact = false
): string {
  const code = currency.toUpperCase();
  const rate = rates[code] ?? DEFAULT_CURRENCY_RATES[code] ?? 1;
  const amount = usd * rate;
  const sym = currencySymbol(code);
  const zeroDec = code === 'JPY' || code === 'KRW';

  if (compact) {
    if (amount >= 10000) return `${sym}${(amount / 1000).toFixed(1)}k`;
    if (amount >= 1000) return `${sym}${Math.round(amount).toLocaleString()}`;
    if (zeroDec) return `${sym}${Math.round(amount).toLocaleString()}`;
    if (amount >= 100) return `${sym}${amount.toFixed(0)}`;
    if (amount >= 10) return `${sym}${amount.toFixed(1)}`;
    return `${sym}${amount.toFixed(2)}`;
  }

  if (zeroDec) return `${sym}${Math.round(amount).toLocaleString()}`;
  return `${sym}${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatNativeAmount(amount: number, code: string): string {
  const sym = currencySymbol(code);
  const zeroDec = code.toUpperCase() === 'JPY' || code.toUpperCase() === 'KRW';
  return zeroDec
    ? `${sym}${Math.round(amount).toLocaleString()}`
    : `${sym}${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPercent(value: number): string {
  const clamped = Math.min(Math.max(value, 0), 100);
  if (clamped > 0 && clamped < 1) return '<1%';
  return `${Math.round(clamped)}%`;
}

export function formatCompactTokens(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${(n / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return `${Math.round(n)}`;
}

export function formatTickTo(isoDate?: string, nowMs = Date.now()): string {
  if (!isoDate) return '—';
  const target = Date.parse(isoDate);
  if (Number.isNaN(target)) return '—';
  const sec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (sec < 60) return '<1m';
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return remHrs > 0 ? `${days}d ${remHrs}h` : `${days}d`;
}

export function formatResetLabel(
  isoDate: string | undefined,
  format: ResetTimeFormat,
  clockStyle: ClockStyle,
  isZh: boolean,
  nowMs = Date.now()
): string {
  if (!isoDate) return '';
  const target = Date.parse(isoDate);
  if (Number.isNaN(target)) return '';

  if (format === 'countdown') {
    const sec = Math.max(0, Math.floor((target - nowMs) / 1000));
    if (sec < 60) return t(isZh, 'Resets in <1m', '不足 1 分钟后重置');
    const mins = Math.floor(sec / 60);
    if (mins < 60) return t(isZh, `Resets in ${mins}m`, `${mins} 分钟后重置`);
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hrs < 24) {
      return remMins > 0
        ? t(isZh, `Resets in ${hrs}h ${remMins}m`, `${hrs} 小时 ${remMins} 分后重置`)
        : t(isZh, `Resets in ${hrs}h`, `${hrs} 小时后重置`);
    }
    const days = Math.floor(hrs / 24);
    const remHrs = hrs % 24;
    return remHrs > 0
      ? t(isZh, `Resets in ${days}d ${remHrs}h`, `${days} 天 ${remHrs} 小时后重置`)
      : t(isZh, `Resets in ${days}d`, `${days} 天后重置`);
  }

  const d = new Date(target);
  const now = new Date(nowMs);
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tomorrow.getFullYear() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getDate() === tomorrow.getDate();

  const hour12 = clockStyle === 'twelveHour' ? true : clockStyle === 'twentyFourHour' ? false : undefined;
  const timeStr = d.toLocaleTimeString(isZh ? 'zh-CN' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12,
  });

  if (sameDay) return t(isZh, `Resets ${timeStr}`, `今天 ${timeStr} 重置`);
  if (isTomorrow) return t(isZh, `Resets tomorrow ${timeStr}`, `明天 ${timeStr} 重置`);
  const dateStr = d.toLocaleDateString(isZh ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' });
  return t(isZh, `Resets ${dateStr} ${timeStr}`, `${dateStr} ${timeStr} 重置`);
}

export function formatAge(isoDate: string | undefined, isZh: boolean, nowMs = Date.now()): string {
  if (!isoDate) return '—';
  const ms = Date.parse(isoDate);
  if (Number.isNaN(ms)) return '—';
  const sec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (sec < 60) return t(isZh, 'just now', '刚刚');
  const mins = Math.floor(sec / 60);
  if (mins < 60) return t(isZh, `${mins}m ago`, `${mins} 分钟前`);
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t(isZh, `${hrs}h ago`, `${hrs} 小时前`);
  const days = Math.floor(hrs / 24);
  return t(isZh, `${days}d ago`, `${days} 天前`);
}

export function formatFigureText(usedPercent: number, mode: MeterMode, isZh: boolean): string {
  const val = mode === 'remaining' ? 100 - usedPercent : usedPercent;
  const pct = formatPercent(val);
  if (mode === 'used') return t(isZh, `${pct} used`, `已用 ${pct}`);
  return t(isZh, `${pct} left`, `剩余 ${pct}`);
}

export function formatWindowTitle(seconds: number, isZh: boolean): string {
  if (seconds <= 0) return t(isZh, 'Quota', '额度');
  if (seconds === 604800) return t(isZh, 'Weekly window', '周窗口');
  if (seconds === 86400) return t(isZh, 'Daily window', '日窗口');
  if (seconds === 2592000 || seconds === 2678400 || seconds === 2628000) return t(isZh, 'Monthly window', '月窗口');
  if (seconds % 86400 === 0) {
    const d = seconds / 86400;
    return t(isZh, `${d}-day window`, `${d} 天窗口`);
  }
  if (seconds % 3600 === 0) {
    const h = seconds / 3600;
    return t(isZh, `${h}-hour window`, `${h} 小时窗口`);
  }
  const m = Math.max(1, Math.round(seconds / 60));
  return t(isZh, `${m}-minute window`, `${m} 分钟窗口`);
}
