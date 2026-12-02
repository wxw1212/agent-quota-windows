import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Flame, RefreshCw } from 'lucide-react';
import { PROVIDER_MAP } from '../../shared/providers';
import {
  formatCompactTokens,
  formatFigureText,
  formatMoney,
  formatPercent,
  formatResetLabel,
  formatTickTo,
  t,
} from '../../shared/format';
import {
  alertBand,
  computeWindowPace,
  figureColor,
  PALETTE,
  shortWindowLabel,
  shownPercent,
  usageRampHex,
  windowDisplayName,
  windowMenuName,
} from '../../shared/usageRamp';
import type {
  AppStateSnapshot,
  DailyCost,
  MenuBarStyle,
  MeterMode,
  MeterStyle,
  ProviderID,
  ServiceStatus,
  UsageWindow,
} from '../../shared/types';

export function ProviderGlyph({
  id,
  size = 16,
  onDark = true,
}: {
  id: ProviderID;
  size?: number;
  onDark?: boolean;
}) {
  const meta = PROVIDER_MAP[id];
  const filter = meta.neutralLogo ? (onDark ? 'brightness(0) invert(1)' : 'brightness(0)') : undefined;
  return (
    <img
      src={`./logos/${meta.logoFile}`}
      alt={meta.nameEn}
      draggable={false}
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        flexShrink: 0,
        filter,
      }}
    />
  );
}

export function PlanChips({ labels, title }: { labels: string[]; title?: string }) {
  if (labels.length === 0) return null;
  const spelled = labels.map((l) => l.replace(/_/g, ' ').toUpperCase()).join(' · ');
  return (
    <span
      title={title || spelled}
      className="mono"
      style={{
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: '0.6px',
        color: 'rgba(255,255,255,0.78)',
        background: 'rgba(255,255,255,0.10)',
        borderRadius: 4,
        padding: '2px 5px',
        lineHeight: 1.1,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 135,
      }}
    >
      {spelled}
    </span>
  );
}

export function ServiceStatusMark({ status, isZh }: { status: ServiceStatus; isZh: boolean }) {
  const colorMap = {
    operational: PALETTE.live,
    minor: PALETTE.amber,
    major: PALETTE.red,
    critical: PALETTE.red,
    maintenance: '#0A84FF',
  };
  const labelMap = {
    operational: t(isZh, 'Service OK', '服务正常'),
    minor: t(isZh, 'Minor outage', '轻微故障'),
    major: t(isZh, 'Partial outage', '部分故障'),
    critical: t(isZh, 'Major outage', '重大故障'),
    maintenance: t(isZh, 'Maintenance', '维护中'),
  };
  const color = colorMap[status.level];

  if (status.level === 'operational') {
    return (
      <span
        title={status.description}
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: color,
          display: 'inline-block',
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <span
      title={status.description}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        fontSize: 10,
        color,
        whiteSpace: 'nowrap',
      }}
    >
      <AlertTriangle size={10} />
      <span>{labelMap[status.level]}</span>
    </span>
  );
}

export function ArcRing({
  fraction,
  color,
  size = 46,
  lineWidth = 3,
  trackAlpha = 0.14,
}: {
  fraction: number;
  color: string;
  size?: number;
  lineWidth?: number;
  trackAlpha?: number;
}) {
  const r = (size - lineWidth) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0.012, Math.min(1, fraction));
  const offset = circ * (1 - clamped);
  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', display: 'block' }}>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={`rgba(255,255,255,${trackAlpha})`}
        strokeWidth={lineWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={lineWidth}
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        style={{ transition: 'stroke-dashoffset 0.35s var(--ease-strong), stroke 0.25s ease' }}
      />
    </svg>
  );
}

/** Exact port of Meter.swift (Continuous capsule OR Stepped 5px+2px segments + even-pace tick) */
export function Meter({
  percent,
  tint,
  style,
  height = 5,
  track = 'rgba(255,255,255,0.16)',
  paceFraction,
  showPaceTick = false,
}: {
  percent?: number;
  tint: string;
  style: MeterStyle;
  height?: number;
  track?: string;
  paceFraction?: number; // 0..1 along bar
  showPaceTick?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(220);

  useEffect(() => {
    if (!hostRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 20) setWidth(w);
    });
    ro.observe(hostRef.current);
    return () => ro.disconnect();
  }, []);

  const clamped = percent !== undefined ? Math.min(Math.max(percent, 0), 100) : undefined;
  const segCount = Math.max(8, Math.floor((width + 2) / 7));
  const litCount =
    clamped !== undefined && clamped > 0
      ? Math.max(1, Math.min(segCount, Math.round((segCount * clamped) / 100)))
      : 0;

  return (
    <div
      ref={hostRef}
      style={{
        position: 'relative',
        width: '100%',
        height: style === 'stepped' ? height + 3 : height,
        display: 'flex',
        alignItems: 'center',
      }}
    >
      {style === 'continuous' ? (
        <div
          style={{
            width: '100%',
            height,
            borderRadius: 999,
            background: track,
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {clamped !== undefined && clamped > 0 && (
            <div
              style={{
                width: `${Math.max(1.5, clamped)}%`,
                height: '100%',
                borderRadius: 999,
                background: tint,
                transition: 'width 0.32s var(--ease-strong), background 0.25s ease',
              }}
            />
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 2, width: '100%', height: height + 3 }}>
          {Array.from({ length: segCount }, (_, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: '100%',
                borderRadius: 1.5,
                background: i < litCount ? tint : track,
                transition: 'background 0.2s ease',
              }}
            />
          ))}
        </div>
      )}

      {showPaceTick && paceFraction !== undefined && paceFraction > 0.02 && paceFraction < 0.98 && (
        <div
          style={{
            position: 'absolute',
            left: `${paceFraction * 100}%`,
            top: -1.5,
            bottom: -1.5,
            width: 1.5,
            borderRadius: 1,
            background: 'rgba(255,255,255,0.85)',
            boxShadow: '0 0 3px rgba(0,0,0,0.9)',
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
}

/** Exact port of QuotaRowView in QuotaComponents.swift */
export function QuotaRow({
  state,
  id,
  window: win,
  isZh,
  compact = false,
  allowsPick = true,
  onToggleMode,
  onToggleResetFormat,
  onPickHeadline,
}: {
  state: AppStateSnapshot;
  id: ProviderID;
  window: UsageWindow;
  isZh: boolean;
  compact?: boolean;
  allowsPick?: boolean;
  onToggleMode: () => void;
  onToggleResetFormat: () => void;
  onPickHeadline?: (windowId: string | null) => void;
}) {
  const cfg = state.config;
  const meta = PROVIDER_MAP[id];
  const used = win.usedPercent;
  const shown = used !== undefined ? shownPercent(used, cfg.meterMode) : undefined;
  const band = alertBand(used, cfg.alerts);
  const pace = computeWindowPace(win);
  const picked = cfg.headlineWindows[id] === win.id;
  const justReset = state.recentResets.some((r) => r.provider === id && r.windowId === win.id);

  // Bar tint according to UrgencyStyle
  let barTint = `#${meta.accentHex}`;
  if (used !== undefined) {
    if (cfg.urgencyStyle === 'bar') {
      if (band === 'critical') barTint = PALETTE.red;
      else if (band === 'warning') barTint = PALETTE.amber;
      else barTint = `#${meta.accentHex}`;
    } else if (cfg.urgencyStyle === 'figure') {
      barTint = `#${meta.accentHex}`;
    } else if (cfg.urgencyStyle === 'pace') {
      if (pace?.verdict === 'over' || pace?.verdict === 'spent') barTint = PALETTE.red;
      else if (pace?.verdict === 'tight') barTint = PALETTE.amber;
      else barTint = PALETTE.live;
    }
  }

  const figColor =
    cfg.urgencyStyle === 'figure' || band !== 'none'
      ? figureColor(band, 'rgba(255,255,255,0.92)')
      : 'rgba(255,255,255,0.92)';

  const showTick =
    Boolean(pace) &&
    (cfg.alwaysShowPace || pace?.verdict === 'tight' || pace?.verdict === 'over' || pace?.verdict === 'spent');

  const paceFraction = pace
    ? cfg.meterMode === 'remaining'
      ? Math.max(0, Math.min(1, (100 - pace.expectedPercent) / 100))
      : Math.max(0, Math.min(1, pace.expectedPercent / 100))
    : undefined;

  const badge = shortWindowLabel(win.windowSeconds);
  const resetStr = justReset
    ? t(isZh, 'Just reset', '刚刚重置')
    : formatResetLabel(win.resetsAt, cfg.resetTimeFormat, cfg.clockStyle, isZh);

  let paceNote: string | null = null;
  if (pace) {
    if (pace.verdict === 'over' && pace.secondsToExhaustion != null) {
      const exhaustIso = new Date(Date.now() + pace.secondsToExhaustion * 1000).toISOString();
      paceNote = t(isZh, `Runs out in ${formatTickTo(exhaustIso)}`, `预计 ${formatTickTo(exhaustIso)} 用完`);
    } else if (pace.verdict === 'tight') {
      paceNote = t(isZh, `~${Math.round(pace.projectedRemainingAtReset)}% left at reset`, `重置时预计剩 ~${Math.round(pace.projectedRemainingAtReset)}%`);
    } else if (cfg.alwaysShowPace) {
      paceNote = t(isZh, `~${Math.round(pace.projectedRemainingAtReset)}% left at reset`, `重置时预计剩 ~${Math.round(pace.projectedRemainingAtReset)}%`);
    }
  }

  const handleDblClick = () => {
    if (!allowsPick || used === undefined || !onPickHeadline) return;
    onPickHeadline(picked ? null : win.id);
  };

  if (compact) {
    return (
      <div
        onDoubleClick={handleDblClick}
        className={justReset ? 'qb-reset-flash' : undefined}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '2px 4px',
          margin: '0 -4px',
          borderRadius: 6,
          background: picked ? 'rgba(255,255,255,0.06)' : undefined,
        }}
      >
        <span
          title={win.note || windowMenuName(win)}
          style={{
            width: 82,
            fontSize: 10.5,
            fontWeight: 500,
            color: 'rgba(255,255,255,0.85)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flexShrink: 0,
          }}
        >
          {windowMenuName(win)}
        </span>
        <div style={{ flex: 1 }}>
          <Meter
            percent={shown}
            tint={barTint}
            style={cfg.meterStyle}
            height={4}
            paceFraction={paceFraction}
            showPaceTick={showTick}
          />
        </div>
        {(pace?.verdict === 'over' || pace?.verdict === 'spent') && (
          <span title={paceNote || ''} style={{ color: PALETTE.red, display: 'inline-flex' }}>
            <Flame size={10} />
          </span>
        )}
        <span
          onClick={(e) => {
            e.stopPropagation();
            onToggleMode();
          }}
          title={used !== undefined ? formatFigureText(used, cfg.meterMode, isZh) : ''}
          className="tabular"
          style={{
            width: 34,
            textAlign: 'right',
            fontSize: 10.5,
            fontWeight: 600,
            color: figColor,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {shown !== undefined ? formatPercent(shown) : win.detail || '—'}
        </span>
        <span
          onClick={(e) => {
            e.stopPropagation();
            onToggleResetFormat();
          }}
          className="mono"
          style={{
            width: 48,
            textAlign: 'right',
            fontSize: 9.5,
            color: justReset ? PALETTE.live : 'rgba(255,255,255,0.42)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {justReset ? t(isZh, 'Reset', '重置') : formatTickTo(win.resetsAt)}
        </span>
      </div>
    );
  }

  return (
    <div
      onDoubleClick={handleDblClick}
      className={justReset ? 'qb-reset-flash' : undefined}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
        padding: '3px 6px',
        margin: '0 -6px',
        borderRadius: 6,
        background: picked ? 'rgba(255,255,255,0.045)' : undefined,
      }}
    >
      {/* Top line: length badge + scope/title + pace verdict */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {badge && (
          <span
            className="mono"
            style={{
              fontSize: 9,
              fontWeight: 700,
              color: 'rgba(255,255,255,0.75)',
              background: 'rgba(255,255,255,0.10)',
              borderRadius: 4,
              padding: '1px 5px',
              lineHeight: 1.3,
              flexShrink: 0,
            }}
          >
            {badge}
          </span>
        )}
        <span
          title={win.note || win.title}
          style={{
            fontSize: 11.5,
            fontWeight: 500,
            color: 'rgba(255,255,255,0.88)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {badge && !win.scope && !win.label ? win.title : windowDisplayName(win)}
        </span>
        {picked && (
          <span
            title={t(isZh, 'Pinned to icon', '已钉为菜单栏主读数')}
            style={{
              width: 5,
              height: 5,
              borderRadius: '50%',
              background: PALETTE.live,
              flexShrink: 0,
            }}
          />
        )}
        <div style={{ flex: 1 }} />
        {paceNote && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              fontSize: 10,
              fontWeight: 500,
              color:
                pace?.verdict === 'over' || pace?.verdict === 'spent'
                  ? PALETTE.red
                  : pace?.verdict === 'tight'
                    ? PALETTE.amber
                    : 'rgba(255,255,255,0.48)',
              whiteSpace: 'nowrap',
            }}
          >
            {(pace?.verdict === 'over' || pace?.verdict === 'spent') && <Flame size={10} />}
            <span>{paceNote}</span>
          </span>
        )}
      </div>

      {/* Quota bar */}
      <Meter
        percent={shown}
        tint={barTint}
        style={cfg.meterStyle}
        height={5}
        paceFraction={paceFraction}
        showPaceTick={showTick}
      />

      {/* Bottom line: figure (click toggles used/left) + detail + reset time (click toggles countdown/exact) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {used !== undefined ? (
          <span
            onClick={(e) => {
              e.stopPropagation();
              onToggleMode();
            }}
            title={t(isZh, 'Click to switch Used / Remaining', '点击切换已用 / 剩余')}
            className="tabular"
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: figColor,
              cursor: 'pointer',
            }}
          >
            {formatFigureText(used, cfg.meterMode, isZh)}
          </span>
        ) : null}
        {win.detail && (
          <span className="mono" style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.48)' }}>
            {used !== undefined ? `· ${win.detail}` : win.detail}
          </span>
        )}
        <div style={{ flex: 1 }} />
        {resetStr && (
          <span
            onClick={(e) => {
              e.stopPropagation();
              onToggleResetFormat();
            }}
            title={t(isZh, 'Click to switch Countdown / Exact time', '点击切换倒计时 / 具体时间')}
            className="tabular"
            style={{
              fontSize: 10.5,
              color: justReset ? PALETTE.live : 'rgba(255,255,255,0.45)',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {resetStr}
          </span>
        )}
      </div>
    </div>
  );
}

export function TrendBars({
  days,
  accentHex,
  currency,
  rates,
  source,
  width = 170,
  height = 24,
}: {
  days: DailyCost[];
  accentHex: string;
  currency: string;
  rates: Record<string, number>;
  source?: 'claudeCode' | 'codexCLI' | 'openCode';
  width?: number;
  height?: number;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const vals = days.map((d) => (source ? d.bySource[source] ?? 0 : d.tokens));
  const peak = Math.max(1, ...vals);

  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, width, height }}>
      {days.map((d, idx) => {
        const v = vals[idx];
        const h = v > 0 ? Math.max(3, Math.round((v / peak) * height)) : 2;
        const usd = source ? d.usdBySource[source] ?? 0 : d.usd;
        return (
          <div
            key={d.day}
            onMouseEnter={() => setHovered(idx)}
            onMouseLeave={() => setHovered(null)}
            title={`${d.day} · ${formatCompactTokens(v)} tokens · ${formatMoney(usd, currency, rates)}`}
            style={{
              flex: 1,
              height: h,
              borderRadius: 1.5,
              background: `#${accentHex}`,
              opacity: v > 0 ? (hovered === null || hovered === idx ? 0.92 : 0.4) : 0.14,
              transition: 'opacity 0.12s ease',
            }}
          />
        );
      })}
    </div>
  );
}

export function ProviderRefreshBtn({
  loading,
  onClick,
  title,
}: {
  loading: boolean;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      className="qb-icon-btn"
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        if (!loading) onClick();
      }}
    >
      <RefreshCw size={11} className={loading ? 'qb-spin' : undefined} />
    </button>
  );
}

/** SVG preview of all 11 QuotaBar menu bar icon styles for Settings -> Appearance */
export function MenuBarStylePreview({
  style,
  percent = 65,
  color = 'currentColor',
}: {
  style: MenuBarStyle;
  percent?: number;
  color?: string;
}) {
  const frac = Math.max(0, Math.min(1, percent / 100));
  const track = 'currentColor';

  switch (style) {
    case 'bar':
      return (
        <svg width="26" height="20" viewBox="0 0 26 20">
          <rect x="3" y="7.5" width="20" height="5" rx="2.5" fill={track} opacity="0.28" />
          <rect x="3" y="7.5" width={Math.max(4, 20 * frac)} height="5" rx="2.5" fill={color} />
        </svg>
      );
    case 'ring': {
      const r = 6.5;
      const c = 2 * Math.PI * r;
      return (
        <svg width="24" height="20" viewBox="0 0 24 20">
          <circle cx="12" cy="10" r={r} fill="none" stroke={track} strokeWidth="2.6" opacity="0.28" />
          <circle
            cx="12"
            cy="10"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - frac)}
            transform="rotate(-90 12 10)"
          />
        </svg>
      );
    }
    case 'columns':
      return (
        <svg width="24" height="20" viewBox="0 0 24 20">
          {[6, 9, 12, 15].map((h, i) => (
            <rect
              key={i}
              x={4 + i * 4.5}
              y={17 - h}
              width="3"
              height={h}
              rx="1.2"
              fill={i < 3 ? color : 'none'}
              stroke={i < 3 ? 'none' : color}
              strokeOpacity="0.65"
              strokeWidth="1.2"
            />
          ))}
        </svg>
      );
    case 'percent':
      return (
        <svg width="28" height="20" viewBox="0 0 28 20">
          <text
            x="14"
            y="14"
            textAnchor="middle"
            fill={color}
            fontSize="11"
            fontWeight="700"
            fontFamily="monospace"
          >
            {Math.round(percent)}%
          </text>
        </svg>
      );
    case 'dual':
      return (
        <svg width="28" height="20" viewBox="0 0 28 20">
          {[0, 1].map((row) =>
            [0, 1, 2, 3, 4].map((col) => {
              const lit = row === 0 ? col < 3 : col < 4;
              return (
                <rect
                  key={`${row}-${col}`}
                  x={2 + col * 5}
                  y={4 + row * 7}
                  width="3.8"
                  height="5"
                  rx="1"
                  fill={lit ? color : 'none'}
                  stroke={lit ? 'none' : color}
                  strokeOpacity="0.65"
                  strokeWidth="1.1"
                />
              );
            })
          )}
        </svg>
      );
    case 'dualBar':
      return (
        <svg width="26" height="20" viewBox="0 0 26 20">
          <rect x="3" y="4.5" width="20" height="4.2" rx="2.1" fill={track} opacity="0.28" />
          <rect x="3" y="4.5" width="12" height="4.2" rx="2.1" fill={color} />
          <rect x="3" y="11.3" width="20" height="4.2" rx="2.1" fill={track} opacity="0.28" />
          <rect x="3" y="11.3" width="16" height="4.2" rx="2.1" fill={color} />
        </svg>
      );
    case 'segments':
      return (
        <svg width="28" height="20" viewBox="0 0 28 20">
          {[0, 1, 2, 3, 4].map((col) => {
            const lit = col < 3;
            return (
              <rect
                key={col}
                x={2 + col * 5}
                y={6}
                width="3.8"
                height="8"
                rx="1.2"
                fill={lit ? color : 'none'}
                stroke={lit ? 'none' : color}
                strokeOpacity="0.65"
                strokeWidth="1.2"
              />
            );
          })}
        </svg>
      );
    case 'grid':
      return (
        <svg width="22" height="20" viewBox="0 0 22 20">
          {Array.from({ length: 9 }, (_, i) => {
            const row = 2 - Math.floor(i / 3);
            const col = i % 3;
            const lit = i < 6;
            return (
              <rect
                key={i}
                x={3.5 + col * 5.2}
                y={2.5 + row * 5.2}
                width="4"
                height="4"
                rx="1"
                fill={lit ? color : 'none'}
                stroke={lit ? 'none' : color}
                strokeOpacity="0.65"
                strokeWidth="1"
              />
            );
          })}
        </svg>
      );
    case 'battery':
      return (
        <svg width="28" height="20" viewBox="0 0 28 20">
          <rect x="2" y="5" width="20" height="10" rx="2.5" fill="none" stroke={color} strokeOpacity="0.7" strokeWidth="1.4" />
          <rect x="23" y="8" width="2.2" height="4" rx="0.8" fill={color} opacity="0.7" />
          <rect x="4.2" y="7.2" width={Math.max(3, 15.6 * frac)} height="5.6" rx="1" fill={color} />
        </svg>
      );
    case 'gauge':
      return (
        <svg width="24" height="20" viewBox="0 0 24 20">
          <path d="M 4 15 A 8 8 0 0 1 20 15" fill="none" stroke={track} strokeWidth="2.6" strokeLinecap="round" opacity="0.28" />
          <path d="M 4 15 A 8 8 0 0 1 16 8.1" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'ticks':
      return (
        <svg width="26" height="20" viewBox="0 0 26 20">
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={i} x={3 + i * 4.8} y="4.5" width="1.2" height="3.5" rx="0.5" fill={color} opacity="0.45" />
          ))}
          <rect x="3" y="10.5" width="20" height="4.8" rx="2.4" fill={track} opacity="0.28" />
          <rect x="3" y="10.5" width={Math.max(4, 20 * frac)} height="4.8" rx="2.4" fill={color} />
        </svg>
      );
  }
}

export function formatUsageRampColor(usedPercent: number | undefined): string {
  if (usedPercent === undefined) return 'rgba(255,255,255,0.28)';
  return `#${usageRampHex(usedPercent)}`;
}
