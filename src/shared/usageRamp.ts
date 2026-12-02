import type { AlertLevel, AlertSettings, MeterMode, PaceVerdict, UsageWindow } from './types';

// Exact 9-stop continuous ramp from UsageRamp.swift (50% -> 90%, 5% steps)
const RAMP_STOPS = [
  '34C759', // 50
  '4FC447', // 55
  '82B91F', // 60
  'A8A81E', // 65
  'BF961C', // 70
  'D0801B', // 75
  'DE6418', // 80
  'E83A1A', // 85
  'DC2626', // 90
];

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex, 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function blendHex(a: string, b: string, t: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return [r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Exact port of QuotaModel.UsageRamp.hex(used:) */
export function usageRampHex(usedPercent: number): string {
  const p = Math.min(Math.max(usedPercent, 0), 100);
  if (p <= 50) return RAMP_STOPS[0];
  if (p >= 90) return RAMP_STOPS[8];
  const x = (p - 50) / 5;
  const i = Math.floor(x);
  return blendHex(RAMP_STOPS[i], RAMP_STOPS[i + 1], x - i);
}

export const PALETTE = {
  live: '#3DD68C',
  amber: '#F5A524',
  red: '#E5484D',
  cobalt: '#0047AB',
  figureAmber: '#E8A85A',
  figureRed: '#E65F5F',
  switchOn: '#34C759',
  accentLight: '#3F3F46',
  inkLight: '#FFFFFF',
  accentDark: '#E4E4E7',
  inkDark: '#18181B',
  settingsBgLight: '#E9E8E8',
  settingsBgDark: '#242426',
  deskCard: '#1C1D21',
};

export function alertBand(usedPercent: number | undefined, alerts: AlertSettings): AlertLevel {
  if (usedPercent === undefined || Number.isNaN(usedPercent)) return 'none';
  if (usedPercent >= alerts.criticalThreshold) return 'critical';
  if (usedPercent >= alerts.warningThreshold) return 'warning';
  return 'none';
}

export function figureColor(level: AlertLevel, rest = '#FFFFFF'): string {
  if (level === 'critical') return PALETTE.figureRed;
  if (level === 'warning') return PALETTE.figureAmber;
  return rest;
}

export function alertColor(level: AlertLevel): string {
  if (level === 'critical') return PALETTE.red;
  if (level === 'warning') return PALETTE.amber;
  return PALETTE.cobalt;
}

export function shownPercent(usedPercent: number, mode: MeterMode): number {
  const clamped = Math.min(Math.max(usedPercent, 0), 100);
  return mode === 'remaining' ? 100 - clamped : clamped;
}

export interface WindowPace {
  expectedPercent: number;
  actualPercent: number;
  secondsToExhaustion: number | null;
  secondsToReset: number;
  projectedRemainingAtReset: number;
  verdict: PaceVerdict;
}

/** Exact port of UsageWindow.pace(now:) */
export function computeWindowPace(window: UsageWindow, nowMs = Date.now()): WindowPace | null {
  if (window.usedPercent === undefined || !window.windowSeconds || window.windowSeconds <= 0 || !window.resetsAt) {
    return null;
  }
  const resetMs = Date.parse(window.resetsAt);
  if (Number.isNaN(resetMs)) return null;
  const remaining = (resetMs - nowMs) / 1000;
  if (remaining <= 0 || remaining > window.windowSeconds) return null;

  const elapsed = window.windowSeconds - remaining;
  if (elapsed <= 60) return null;

  const expected = (elapsed / window.windowSeconds) * 100;
  const used = window.usedPercent;
  const rate = used / elapsed;
  const exhaustsIn = rate > 0 ? (100 - used) / rate : Infinity;
  const projectedUsedAtReset = Math.min(200, used + rate * remaining);
  const projectedRemainingAtReset = Math.max(0, 100 - projectedUsedAtReset);

  let verdict: PaceVerdict = 'onTrack';
  if (used >= 100) {
    verdict = 'spent';
  } else if (used > expected && exhaustsIn < remaining) {
    verdict = 'over';
  } else if (projectedRemainingAtReset < 10) {
    verdict = 'tight';
  } else if (used < expected * 0.7) {
    verdict = 'relaxed';
  }

  return {
    expectedPercent: expected,
    actualPercent: used,
    secondsToExhaustion: Number.isFinite(exhaustsIn) ? exhaustsIn : null,
    secondsToReset: remaining,
    projectedRemainingAtReset,
    verdict,
  };
}

export function windowHorizon(w: UsageWindow): 'short' | 'long' {
  if (!w.windowSeconds) return 'long';
  return w.windowSeconds < 86400 ? 'short' : 'long';
}

export function shortWindowLabel(seconds?: number): string | null {
  if (!seconds || seconds <= 0) return null;
  if (seconds % 86400 === 0) return `${seconds / 86400}d`;
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  if (seconds >= 60) return `${Math.round(seconds / 60)}m`;
  return `${seconds}s`;
}

export function windowDisplayName(w: UsageWindow): string {
  return w.label || w.scope || w.title;
}

export function windowMenuName(w: UsageWindow): string {
  const short = shortWindowLabel(w.windowSeconds);
  if (w.scope && short) return `${windowDisplayName(w)} · ${short}`;
  return windowDisplayName(w);
}
