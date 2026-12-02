import type { DeskCard, QuotaConfig, UsageSnapshot, UsageWindow } from './types';
import { windowHorizon } from './usageRamp';

export function defaultDeskCards(): DeskCard[] {
  return [
    { id: 'card-focus-1', style: 'focus', size: 'medium', provider: null, source: null, x: 0.94, y: 0.08 },
    { id: 'card-trend-1', style: 'trend', size: 'medium', provider: null, source: null, x: 0.94, y: 0.44 },
  ];
}

export const DEFAULT_CONFIG: QuotaConfig = {
  language: 'system',
  theme: 'system',
  enabled: ['antigravity', 'claude', 'codex', 'cursor', 'deepseek'],
  selected: 'antigravity',
  refreshMinutes: 5,
  launchAtLogin: false,
  demoMode: false,

  iconMode: 'meter',
  iconStyle: 'dual',
  meterMode: 'remaining',
  meterStyle: 'stepped',
  urgencyStyle: 'bar',
  panelDensity: 'regular',
  panelTranslucent: false,
  showSpendCard: true,
  spendMetric: 'cost',
  tokenCounting: 'all',
  currency: 'USD',
  resetTimeFormat: 'countdown',
  clockStyle: 'automatic',
  alwaysShowPace: false,
  reduceMotion: false,
  privacyMasked: false,

  presentation: 'menuBar',
  displayId: null,
  islandGlow: true,
  islandSweepAlways: false,
  islandAutoPeek: true,
  islandOpensOnHover: true,
  islandIconsOnly: true,
  islandWidePanel: false,
  islandChart: 'stepped',
  islandPin: null,
  dockEdge: 'right',
  dockAlwaysVisible: false,
  dockPin: null,
  widgetEnabled: false,
  widgetAlwaysOnTop: false,
  widgetSortsByUrgency: false,
  deskCards: defaultDeskCards(),

  expandedCards: [],
  hiddenProviders: {},
  headlineWindows: {},
  placeWindows: {},
  welcomeDismissed: false,
  keyAccounts: {},
  activeKeyAccounts: {},

  alerts: {
    notificationsEnabled: true,
    warningThreshold: 80,
    criticalThreshold: 95,
    almostOut: false,
    cuttingClose: false,
    willRunOut: false,
    resetEffects: true,
    resetNotify: 'afterHeavyUse',
  },

  hotkey: 'CommandOrControl+Alt+Q',
  localAPIEnabled: false,
  localAPIPort: 6736,
  proxy: { mode: 'system', url: '' },
  shareSignature: '',
  shareShowsSignature: true,
};

/** Select the headline window for a snapshot: picked window > highest used non-extra > first with percent */
export function selectHeadlineWindow(snapshot?: UsageSnapshot, pickedId?: string): UsageWindow | undefined {
  if (!snapshot) return undefined;
  const percentWindows = snapshot.windows.filter((w) => w.usedPercent !== undefined && !w.credit);
  if (percentWindows.length === 0) return undefined;
  if (pickedId) {
    const found = percentWindows.find((w) => w.id === pickedId);
    if (found) return found;
  }
  const core = percentWindows.filter((w) => !w.extra || w.inUse);
  const pool = core.length > 0 ? core : percentWindows;
  return pool.reduce((best, cur) => ((cur.usedPercent ?? -1) > (best.usedPercent ?? -1) ? cur : best), pool[0]);
}

/** Short and long horizon readings for dual-horizon menu bar icons */
export function selectDualHorizons(snapshot?: UsageSnapshot): { short?: number; long?: number; headline?: number } {
  if (!snapshot) return {};
  const core = snapshot.windows.filter((w) => w.usedPercent !== undefined && !w.credit && (!w.extra || w.inUse));
  const pool = core.length > 0 ? core : snapshot.windows.filter((w) => w.usedPercent !== undefined && !w.credit);
  const shorts = pool.filter((w) => windowHorizon(w) === 'short');
  const longs = pool.filter((w) => windowHorizon(w) === 'long');
  const short = shorts.length > 0 ? Math.max(...shorts.map((w) => w.usedPercent ?? 0)) : undefined;
  const long = longs.length > 0 ? Math.max(...longs.map((w) => w.usedPercent ?? 0)) : undefined;
  const headline = selectHeadlineWindow(snapshot)?.usedPercent;
  return { short, long, headline };
}

/** Up-front 2 primary windows for a provider card (short + long if available, else top 2) */
export function selectPrimaryWindows(snapshot: UsageSnapshot, pickedId?: string): UsageWindow[] {
  const represented = new Set(snapshot.balance?.representedWindowIDs ?? []);
  const eligible = snapshot.windows.filter((w) => !represented.has(w.id) && !w.credit);
  if (eligible.length <= 2) return eligible;

  const picked = pickedId ? eligible.find((w) => w.id === pickedId) : undefined;
  const core = eligible.filter((w) => !w.extra || w.inUse);
  const source = core.length > 0 ? core : eligible;

  const result: UsageWindow[] = [];
  if (picked) result.push(picked);
  const short = source.find((w) => windowHorizon(w) === 'short' && !result.includes(w));
  const long = source.find((w) => windowHorizon(w) === 'long' && !result.includes(w));
  if (short && result.length < 2) result.push(short);
  if (long && result.length < 2) result.push(long);
  for (const w of source) {
    if (result.length >= 2) break;
    if (!result.includes(w)) result.push(w);
  }
  return result;
}
