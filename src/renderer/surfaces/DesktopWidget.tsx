import React, { useRef, useState } from 'react';
import { Clock, DollarSign, Ellipsis, Flame, Plus, Settings, Trash2, User } from 'lucide-react';
import { selectHeadlineWindow } from '../../shared/defaults';
import { PROVIDER_MAP } from '../../shared/providers';
import {
  formatCompactTokens,
  formatMoney,
  formatPercent,
  formatTickTo,
  t,
} from '../../shared/format';
import {
  alertBand,
  computeWindowPace,
  figureColor,
  PALETTE,
  shownPercent,
  usageRampHex,
  windowDisplayName,
} from '../../shared/usageRamp';
import type {
  AppStateSnapshot,
  DeskCard,
  DeskCardSize,
  DeskCardStyle,
  ProviderID,
  QuotaConfig,
} from '../../shared/types';
import { ArcRing, Meter, PlanChips, ProviderGlyph } from '../components/Primitives';

const STYLES: DeskCardStyle[] = ['focus', 'gauge', 'trend', 'daily', 'grid', 'ranking', 'classic'];
const SIZES: DeskCardSize[] = ['small', 'medium', 'large'];

export function deskStyleLabel(s: DeskCardStyle, isZh: boolean): string {
  switch (s) {
    case 'focus':
      return t(isZh, 'Big figure', '大数字');
    case 'gauge':
      return t(isZh, 'Gauge', '环形仪表');
    case 'trend':
      return t(isZh, 'Spend trend', '花费趋势');
    case 'daily':
      return t(isZh, 'Day by day', '每日对比');
    case 'grid':
      return t(isZh, 'Provider grid', '服务商网格');
    case 'ranking':
      return t(isZh, 'Closest first', '紧迫排行');
    case 'classic':
      return t(isZh, 'Classic', '经典');
  }
}

export function deskSizeLabel(s: DeskCardSize, isZh: boolean): string {
  if (s === 'small') return t(isZh, 'Small', '小');
  if (s === 'medium') return t(isZh, 'Medium', '中');
  return t(isZh, 'Large', '大');
}

export function DesktopWidget({
  state,
  cardId,
  isZh,
  updateConfig,
  previewCard,
}: {
  state: AppStateSnapshot;
  cardId?: string;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
  previewCard?: DeskCard;
}) {
  const cfg = state.config;
  const card = previewCard ?? cfg.deskCards.find((c) => c.id === cardId) ?? cfg.deskCards[0];
  const [menuOpen, setMenuOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  if (!card) return null;

  const isSmall = card.size === 'small';
  const isLarge = card.size === 'large';
  const width = isSmall ? 170 : 344;
  const height = isSmall ? 170 : isLarge ? 344 : 224;

  const hidden = new Set(cfg.hiddenProviders.desktop ?? []);
  const visible = cfg.enabled.filter((id) => !hidden.has(id));
  const focusId: ProviderID | undefined =
    card.provider && cfg.enabled.includes(card.provider)
      ? card.provider
      : cfg.selected && visible.includes(cfg.selected)
        ? cfg.selected
        : visible[0];

  const focusMeta = focusId ? PROVIDER_MAP[focusId] : undefined;
  const focusPhase = focusId ? state.phases[focusId] : undefined;
  const focusSnap = focusPhase && (focusPhase.kind === 'loaded' || focusPhase.kind === 'stale') ? focusPhase.snapshot : undefined;
  const focusWindows = (focusSnap?.windows ?? []).filter((w) => w.usedPercent !== undefined);
  const lead = selectHeadlineWindow(focusSnap, focusId ? cfg.headlineWindows[focusId] : undefined) ?? focusWindows[0];
  const other = focusWindows.find((w) => w.id !== lead?.id);
  const leadUsed = lead?.usedPercent ?? 0;
  const leadShown = lead?.usedPercent !== undefined ? shownPercent(leadUsed, cfg.meterMode) : undefined;
  const shownLabel = cfg.meterMode === 'used' ? t(isZh, 'used', '已用') : t(isZh, 'left', '剩余');

  const onMouseDown = (e: React.MouseEvent) => {
    if (previewCard || e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    dragRef.current = { x: e.screenX, y: e.screenY };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = ev.screenX - dragRef.current.x;
      const dy = ev.screenY - dragRef.current.y;
      dragRef.current = { x: ev.screenX, y: ev.screenY };
      void window.quotabar?.moveDeskCard(card.id, dx, dy);
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const formatTime = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const renderSparkline = (values: number[], w: number, h: number, color = PALETTE.live) => {
    const max = Math.max(0.01, ...values);
    const step = values.length > 1 ? w / (values.length - 1) : w;
    const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - (v / max) * (h - 4) - 2).toFixed(1)}`);
    const area = `0,${h} ${pts.join(' ')} ${w},${h}`;
    return (
      <svg width={w} height={h} style={{ display: 'block', overflow: 'visible' }}>
        <polygon points={area} fill={color} fillOpacity="0.14" />
        <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  };

  return (
    <div data-passthrough
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        onMouseDown={onMouseDown}
        onDoubleClick={() => !previewCard && void window.quotabar?.openMenuPanel()}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false);
        }}
        onContextMenu={(e) => {
          if (previewCard) return;
          e.preventDefault();
          setMenuOpen((o) => !o);
        }}
        style={{
          width,
          height,
          borderRadius: isSmall ? 22 : 24,
          background: PALETTE.deskCard,
          border: '1px solid rgba(255,255,255,0.09)',
          padding: isSmall ? 13 : 16,
          color: '#fff',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          cursor: previewCard ? 'default' : 'grab',
          overflow: 'hidden',
        }}
      >
        {/* Quick context button on hover */}
        {!previewCard && (hovered || menuOpen) && (
          <button
            className="qb-icon-btn"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
            style={{
              position: 'absolute',
              top: 10,
              right: 10,
              zIndex: 25,
              background: 'rgba(255,255,255,0.1)',
            }}
          >
            <Ellipsis size={12} />
          </button>
        )}

        {/* Style 1: FOCUS (Big figure) */}
        {card.style === 'focus' && focusId && focusMeta && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <ProviderGlyph id={focusId} size={isSmall ? 15 : 18} onDark />
              <span style={{ fontSize: isSmall ? 13 : 16, fontWeight: 600 }}>
                {isZh ? focusMeta.nameZh : focusMeta.nameEn}
              </span>
              {!isSmall && focusSnap?.planName && <PlanChips labels={[focusSnap.planName]} />}
              <div style={{ flex: 1 }} />
              {!isSmall && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 10.5,
                    color: PALETTE.live,
                    border: `1px solid ${PALETTE.live}88`,
                    borderRadius: 999,
                    padding: '2px 8px',
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: PALETTE.live }} />
                  {t(isZh, 'Service OK', '服务正常')}
                </span>
              )}
            </div>

            <div style={{ flex: 1 }} />
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
              <span
                className="mono"
                style={{
                  fontSize: isSmall ? 42 : 50,
                  fontWeight: 600,
                  lineHeight: 1,
                  color: figureColor(alertBand(lead?.usedPercent, cfg.alerts)),
                }}
              >
                {leadShown !== undefined ? Math.round(leadShown) : '—'}
              </span>
              <span style={{ fontSize: isSmall ? 17 : 21, fontWeight: 600, color: 'rgba(255,255,255,0.58)' }}>%</span>
            </div>
            <div style={{ fontSize: isSmall ? 10.5 : 11.5, color: 'rgba(255,255,255,0.55)', marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {lead ? `${windowDisplayName(lead)} ${shownLabel} · ↻ ${formatTickTo(lead.resetsAt)}` : t(isZh, 'No reading', '暂无读数')}
            </div>

            {!isSmall && (
              <>
                <div style={{ flex: 1 }} />
                <div style={{ display: 'flex', alignItems: 'center', marginTop: 6 }}>
                  <div style={{ flex: 1, textAlign: 'center' }}>
                    <div className="mono" style={{ fontSize: 16, fontWeight: 600, color: PALETTE.live }}>
                      {other?.usedPercent !== undefined ? formatPercent(shownPercent(other.usedPercent, cfg.meterMode)) : '—'}
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.48)' }}>
                      {other ? windowDisplayName(other) : '—'}
                    </div>
                  </div>
                  <div style={{ width: 1, height: 28, background: 'rgba(255,255,255,0.12)' }} />
                  <div style={{ flex: 1, textAlign: 'center' }}>
                    <div className="mono" style={{ fontSize: 16, fontWeight: 600 }}>
                      {focusMeta.costSource
                        ? formatMoney(state.cost.periods.today.bySource[focusMeta.costSource] ?? 0, cfg.currency, state.currencyRates, true)
                        : formatTickTo(lead?.resetsAt)}
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.48)' }}>
                      {focusMeta.costSource ? t(isZh, 'Today', '今日花费') : t(isZh, 'To reset', '后重置')}
                    </div>
                  </div>
                </div>
                {isLarge && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                    {focusWindows.slice(1, 4).map((w) => (
                      <div key={w.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
                          <span style={{ color: 'rgba(255,255,255,0.8)' }}>{windowDisplayName(w)}</span>
                          <span className="mono" style={{ color: figureColor(alertBand(w.usedPercent, cfg.alerts)) }}>
                            {formatPercent(shownPercent(w.usedPercent ?? 0, cfg.meterMode))}
                          </span>
                        </div>
                        <Meter
                          percent={shownPercent(w.usedPercent ?? 0, cfg.meterMode)}
                          tint={`#${usageRampHex(w.usedPercent ?? 0)}`}
                          style={cfg.meterStyle}
                          height={4}
                        />
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ flex: 1 }} />
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 32,
                    padding: '0 10px',
                    borderRadius: 11,
                    background: 'rgba(255,255,255,0.05)',
                    fontSize: 11.5,
                    color: 'rgba(255,255,255,0.78)',
                  }}
                >
                  <User size={12} style={{ opacity: 0.7 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {cfg.privacyMasked ? (isZh ? focusMeta.nameZh : focusMeta.nameEn) : focusSnap?.account || (isZh ? focusMeta.nameZh : focusMeta.nameEn)}
                  </span>
                  <div style={{ flex: 1 }} />
                  <Clock size={11} style={{ opacity: 0.5 }} />
                  <span className="mono" style={{ opacity: 0.6 }}>{formatTime(focusSnap?.fetchedAt)}</span>
                </div>
              </>
            )}
          </>
        )}

        {/* Style 2: GAUGE */}
        {card.style === 'gauge' && focusId && focusMeta && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <ProviderGlyph id={focusId} size={isSmall ? 15 : 18} onDark />
              <span style={{ fontSize: isSmall ? 13 : 16, fontWeight: 600 }}>
                {isZh ? focusMeta.nameZh : focusMeta.nameEn}
              </span>
              {!isSmall && focusSnap?.planName && <PlanChips labels={[focusSnap.planName]} />}
            </div>
            {isSmall ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <div style={{ position: 'relative', width: 92, height: 92, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ArcRing size={92} lineWidth={8} fraction={(leadShown ?? 0) / 100} color={`#${usageRampHex(leadUsed)}`} />
                  <div style={{ position: 'absolute', textAlign: 'center' }}>
                    <div className="mono" style={{ fontSize: 19, fontWeight: 600 }}>
                      {leadShown !== undefined ? formatPercent(leadShown) : '—'}
                    </div>
                  </div>
                </div>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)' }}>
                  {lead ? `${windowDisplayName(lead)} · ${formatTickTo(lead.resetsAt)}` : '—'}
                </span>
              </div>
            ) : (
              <>
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>
                      {lead ? windowDisplayName(lead) : '—'}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                      <span className="mono" style={{ fontSize: 44, fontWeight: 600, color: figureColor(alertBand(lead?.usedPercent, cfg.alerts)) }}>
                        {leadShown !== undefined ? Math.round(leadShown) : '—'}
                      </span>
                      <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.58)' }}>% {shownLabel}</span>
                    </div>
                  </div>
                  <div style={{ position: 'relative', width: 74, height: 74, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <ArcRing size={74} lineWidth={7} fraction={(leadShown ?? 0) / 100} color={`#${usageRampHex(leadUsed)}`} />
                    <div style={{ position: 'absolute' }}>
                      <ProviderGlyph id={focusId} size={24} onDark />
                    </div>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                  <div style={{ background: 'rgba(255,255,255,0.05)', borderRadius: 10, padding: '6px 4px', textAlign: 'center' }}>
                    <div className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>{formatTickTo(lead?.resetsAt)}</div>
                    <div style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.48)' }}>{t(isZh, 'to reset', '后重置')}</div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.05)', borderRadius: 10, padding: '6px 4px', textAlign: 'center' }}>
                    <div className="mono" style={{ fontSize: 12.5, fontWeight: 600, color: lead && computeWindowPace(lead)?.verdict === 'over' ? PALETTE.red : PALETTE.live }}>
                      {lead && computeWindowPace(lead)?.verdict === 'over' ? t(isZh, 'Fast', '偏快') : t(isZh, 'OK', '够用')}
                    </div>
                    <div style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.48)' }}>{t(isZh, 'pace', '节奏')}</div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.05)', borderRadius: 10, padding: '6px 4px', textAlign: 'center' }}>
                    <div className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>
                      {other?.usedPercent !== undefined ? formatPercent(shownPercent(other.usedPercent, cfg.meterMode)) : '—'}
                    </div>
                    <div style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.48)' }}>{other ? windowDisplayName(other) : '—'}</div>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* Style 3: TREND */}
        {card.style === 'trend' && (() => {
          const span = isLarge ? 30 : 14;
          const days = state.cost.daily.slice(-span);
          const vals = days.map((d) => (card.source ? d.usdBySource[card.source] ?? 0 : d.usd));
          const todayVal = vals[vals.length - 1] ?? 0;
          const weekVal = vals.slice(-7).reduce((a, b) => a + b, 0);
          return (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <DollarSign size={isSmall ? 14 : 16} style={{ color: PALETTE.live }} />
                <span style={{ fontSize: isSmall ? 13 : 16, fontWeight: 600 }}>{t(isZh, 'AI spend', 'AI 花费')}</span>
                <div style={{ flex: 1 }} />
                {!isSmall && (
                  <span style={{ fontSize: 10.5, color: PALETTE.live, border: `1px solid ${PALETTE.live}77`, borderRadius: 999, padding: '2px 8px' }}>
                    {t(isZh, 'Live', '实时')}
                  </span>
                )}
              </div>
              <div style={{ flex: 1 }} />
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.52)' }}>{t(isZh, 'Today', '今日')}</div>
                  <div className="mono" style={{ fontSize: isSmall ? 24 : 34, fontWeight: 600 }}>
                    {formatMoney(todayVal, cfg.currency, state.currencyRates, true)}
                  </div>
                </div>
                {!isSmall && renderSparkline(vals, 138, 52)}
              </div>
              {isSmall && <div style={{ marginTop: 6 }}>{renderSparkline(vals, 140, 32)}</div>}
              <div style={{ flex: 1 }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'rgba(255,255,255,0.52)' }}>
                <span>{t(isZh, `7 days ${formatMoney(weekVal, cfg.currency, state.currencyRates, true)}`, `近 7 天 ${formatMoney(weekVal, cfg.currency, state.currencyRates, true)}`)}</span>
                {!isSmall && <span>{t(isZh, `30 days ${formatMoney(state.cost.windowUSD, cfg.currency, state.currencyRates, true)}`, `近 30 天 ${formatMoney(state.cost.windowUSD, cfg.currency, state.currencyRates, true)}`)}</span>}
              </div>
            </>
          );
        })()}

        {/* Style 4: DAILY */}
        {card.style === 'daily' && (() => {
          const days = state.cost.daily.slice(isSmall ? -7 : -14);
          const peak = Math.max(1, ...days.map((d) => d.tokens));
          return (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ fontSize: isSmall ? 13 : 16, fontWeight: 600 }}>{t(isZh, 'Daily tokens', '每日用量')}</span>
                <div style={{ flex: 1 }} />
                <span className="mono" style={{ fontSize: 11, color: PALETTE.live }}>
                  {formatCompactTokens(state.cost.todayTokens)}
                </span>
              </div>
              <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: 4, paddingTop: 14 }}>
                {days.map((d, i) => (
                  <div
                    key={d.day}
                    title={`${d.day} · ${formatCompactTokens(d.tokens)} tokens`}
                    style={{
                      flex: 1,
                      height: `${Math.max(8, Math.round((d.tokens / peak) * 100))}%`,
                      borderRadius: 3,
                      background: i === days.length - 1 ? PALETTE.live : 'rgba(255,255,255,0.22)',
                    }}
                  />
                ))}
              </div>
              <div style={{ marginTop: 8, fontSize: 10, color: 'rgba(255,255,255,0.45)', display: 'flex', justifyContent: 'space-between' }}>
                <span>{days[0]?.day.slice(5)}</span>
                <span>{t(isZh, 'Today', '今天')}</span>
              </div>
            </>
          );
        })()}

        {/* Style 5: GRID */}
        {card.style === 'grid' && (
          <>
            <div className="wordmark" style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', marginBottom: 10 }}>
              QuotaBar
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isSmall ? '1fr 1fr' : '1fr 1fr 1fr',
                gap: 7,
                flex: 1,
              }}
            >
              {visible.slice(0, isSmall ? 4 : isLarge ? 9 : 6).map((id) => {
                const ph = state.phases[id];
                const snap = ph && (ph.kind === 'loaded' || ph.kind === 'stale') ? ph.snapshot : undefined;
                const h = selectHeadlineWindow(snap, cfg.headlineWindows[id]);
                const u = h?.usedPercent;
                const s = u !== undefined ? shownPercent(u, cfg.meterMode) : undefined;
                return (
                  <div
                    key={id}
                    style={{
                      borderRadius: 11,
                      background: 'rgba(255,255,255,0.05)',
                      padding: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <ProviderGlyph id={id} size={14} onDark />
                      <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: figureColor(alertBand(u, cfg.alerts)) }}>
                        {s !== undefined ? formatPercent(s) : '—'}
                      </span>
                    </div>
                    <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {isZh ? PROVIDER_MAP[id].nameZh : PROVIDER_MAP[id].nameEn}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Style 6: RANKING */}
        {card.style === 'ranking' && (() => {
          const ranked = visible
            .map((id) => {
              const ph = state.phases[id];
              const snap = ph && (ph.kind === 'loaded' || ph.kind === 'stale') ? ph.snapshot : undefined;
              const h = selectHeadlineWindow(snap, cfg.headlineWindows[id]);
              return { id, used: h?.usedPercent ?? -1, reset: h?.resetsAt };
            })
            .filter((x) => x.used >= 0)
            .sort((a, b) => b.used - a.used)
            .slice(0, isSmall ? 3 : isLarge ? 6 : 4);
          return (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                <Flame size={14} style={{ color: PALETTE.amber }} />
                <span style={{ fontSize: isSmall ? 12.5 : 14.5, fontWeight: 600 }}>
                  {t(isZh, 'Closest to limit', '紧迫排行')}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                {ranked.map((r) => (
                  <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                      <ProviderGlyph id={r.id} size={13} onDark />
                      <span style={{ fontWeight: 500 }}>{isZh ? PROVIDER_MAP[r.id].nameZh : PROVIDER_MAP[r.id].nameEn}</span>
                      <div style={{ flex: 1 }} />
                      <span className="mono" style={{ fontWeight: 600, color: figureColor(alertBand(r.used, cfg.alerts)) }}>
                        {formatPercent(shownPercent(r.used, cfg.meterMode))}
                      </span>
                    </div>
                    <Meter
                      percent={shownPercent(r.used, cfg.meterMode)}
                      tint={`#${usageRampHex(r.used)}`}
                      style={cfg.meterStyle}
                      height={4}
                    />
                  </div>
                ))}
              </div>
            </>
          );
        })()}

        {/* Style 7: CLASSIC */}
        {card.style === 'classic' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span className="wordmark" style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.65)' }}>QuotaBar</span>
              <span className="mono" style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)' }}>
                {formatTime(state.lastRefreshAt)}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', flex: 1, flexWrap: 'wrap', gap: 8 }}>
              {visible.slice(0, isSmall ? 3 : 5).map((id) => {
                const ph = state.phases[id];
                const snap = ph && (ph.kind === 'loaded' || ph.kind === 'stale') ? ph.snapshot : undefined;
                const h = selectHeadlineWindow(snap, cfg.headlineWindows[id]);
                const u = h?.usedPercent;
                const s = u !== undefined ? shownPercent(u, cfg.meterMode) : undefined;
                return (
                  <div key={id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <div style={{ position: 'relative', width: 42, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <ArcRing size={42} lineWidth={3} fraction={(s ?? 0) / 100} color={u !== undefined ? `#${usageRampHex(u)}` : 'rgba(255,255,255,0.2)'} />
                      <div style={{ position: 'absolute' }}>
                        <ProviderGlyph id={id} size={18} onDark />
                      </div>
                    </div>
                    <span className="mono" style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
                      {s !== undefined ? formatPercent(s) : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Right-click / ⋯ menu overlay */}
        {menuOpen && !previewCard && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              inset: 8,
              background: 'rgba(18, 18, 22, 0.96)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: 14,
              padding: 10,
              zIndex: 40,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 600 }}>{t(isZh, 'Card options', '卡片设置')}</span>
              <button
                onClick={() => setMenuOpen(false)}
                style={{ border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.6)', fontSize: 11, cursor: 'pointer' }}
              >
                {t(isZh, 'Done', '完成')}
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {STYLES.map((st) => (
                <button
                  key={st}
                  onClick={() => void window.quotabar?.updateDeskCard(card.id, { style: st })}
                  style={{
                    border: 'none',
                    borderRadius: 6,
                    padding: '3px 7px',
                    fontSize: 10,
                    background: card.style === st ? '#fff' : 'rgba(255,255,255,0.1)',
                    color: card.style === st ? '#000' : '#fff',
                    cursor: 'pointer',
                  }}
                >
                  {deskStyleLabel(st, isZh)}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              {SIZES.map((sz) => (
                <button
                  key={sz}
                  onClick={() => void window.quotabar?.updateDeskCard(card.id, { size: sz })}
                  style={{
                    flex: 1,
                    border: 'none',
                    borderRadius: 6,
                    padding: '4px 0',
                    fontSize: 10,
                    background: card.size === sz ? '#fff' : 'rgba(255,255,255,0.1)',
                    color: card.size === sz ? '#000' : '#fff',
                    cursor: 'pointer',
                  }}
                >
                  {deskSizeLabel(sz, isZh)}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
              <button
                onClick={() => {
                  void window.quotabar?.addDeskCard(card.id);
                  setMenuOpen(false);
                }}
                style={{
                  flex: 1,
                  border: 'none',
                  borderRadius: 6,
                  padding: '5px 6px',
                  fontSize: 10.5,
                  background: 'rgba(255,255,255,0.12)',
                  color: '#fff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  cursor: 'pointer',
                }}
              >
                <Plus size={11} />
                {t(isZh, 'Add', '添加')}
              </button>
              <button
                onClick={() => {
                  void window.quotabar?.openSettings('presentation');
                  setMenuOpen(false);
                }}
                style={{
                  border: 'none',
                  borderRadius: 6,
                  padding: '5px 8px',
                  fontSize: 10.5,
                  background: 'rgba(255,255,255,0.12)',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                <Settings size={11} />
              </button>
              <button
                onClick={() => {
                  void window.quotabar?.removeDeskCard(card.id);
                  setMenuOpen(false);
                }}
                style={{
                  border: 'none',
                  borderRadius: 6,
                  padding: '5px 8px',
                  fontSize: 10.5,
                  background: 'rgba(229,72,77,0.2)',
                  color: PALETTE.red,
                  cursor: 'pointer',
                }}
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
