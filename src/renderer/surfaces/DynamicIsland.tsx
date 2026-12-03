import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Settings, Share2 } from 'lucide-react';
import { selectHeadlineWindow } from '../../shared/defaults';
import { COST_SOURCE_META, PROVIDER_MAP } from '../../shared/providers';
import {
  formatCompactTokens,
  formatMoney,
  formatPercent,
  formatTickTo,
  t,
} from '../../shared/format';
import {
  alertBand,
  alertColor,
  figureColor,
  PALETTE,
  shortWindowLabel,
  shownPercent,
  usageRampHex,
} from '../../shared/usageRamp';
import type {
  AppStateSnapshot,
  IslandChartStyle,
  IslandPage,
  ProviderID,
  QuotaConfig,
  UsageWindow,
} from '../../shared/types';
import { ArcRing, Meter, PlanChips, ProviderGlyph } from '../components/Primitives';

const CHART_ORDER: IslandChartStyle[] = ['stepped', 'bar', 'ring', 'numeric'];
const PAGES: IslandPage[] = ['quota', 'usage', 'overview'];

export function DynamicIsland({
  state,
  isZh,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const cfg = state.config;
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [page, setPage] = useState<IslandPage>('quota');
  const leaveTimer = useRef<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const hidden = new Set(cfg.hiddenProviders.island ?? []);
  const providers = cfg.islandPin && cfg.enabled.includes(cfg.islandPin)
    ? [cfg.islandPin]
    : cfg.enabled.filter((id) => !hidden.has(id)).slice(0, 4);

  const left = providers.filter((_, i) => i % 2 === 0);
  const right = providers.filter((_, i) => i % 2 === 1);
  const rows = Math.max(1, Math.max(left.length, right.length));
  const wide = cfg.islandWidePanel;

  const worstLevel = providers.reduce<'none' | 'warning' | 'critical'>((acc, id) => {
    const ph = state.phases[id];
    const snap = ph && (ph.kind === 'loaded' || ph.kind === 'stale') ? ph.snapshot : undefined;
    const h = selectHeadlineWindow(snap, cfg.headlineWindows[id]);
    const b = alertBand(h?.usedPercent, cfg.alerts);
    if (b === 'critical' || acc === 'critical') return 'critical';
    if (b === 'warning' || acc === 'warning') return 'warning';
    return 'none';
  }, 'none');

  const glowColor = alertColor(worstLevel);
  const panelWidth = wide ? 800 : 668;
  const panelHeight = 36 + 24 + rows * (wide ? 128 : 108) + 46;

  const openPanel = () => {
    if (leaveTimer.current) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setExpanded(true);
    void window.quotabar?.setIslandExpanded(true, panelHeight + 4, panelWidth);
  };

  const scheduleClose = () => {
    if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      setExpanded(false);
      setHovered(false);
      void window.quotabar?.setIslandExpanded(false);
    }, 280);
  };

  useEffect(() => {
    if (!window.quotabar?.onOverlayCollapse) return;
    return window.quotabar.onOverlayCollapse(() => {
      if (leaveTimer.current) {
        window.clearTimeout(leaveTimer.current);
        leaveTimer.current = null;
      }
      setExpanded(false);
      setHovered(false);
    });
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const report = () => {
      const measured = panelRef.current?.scrollHeight;
      const targetH = measured && measured > 80 ? measured + 2 : panelHeight + 4;
      void window.quotabar?.setIslandExpanded(true, targetH, panelWidth);
    };
    report();
    const el = panelRef.current;
    if (!el) return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, panelHeight, panelWidth, page, cfg.islandChart, state.tick]);

  const cycleChart = () => {
    const idx = CHART_ORDER.indexOf(cfg.islandChart);
    const next = CHART_ORDER[(idx + 1) % CHART_ORDER.length];
    void updateConfig({ islandChart: next });
  };

  const chartLabel = (c: IslandChartStyle) => {
    if (c === 'bar') return t(isZh, 'Bar', '条形');
    if (c === 'ring') return t(isZh, 'Ring', '圆环');
    if (c === 'stepped') return t(isZh, 'Stepped', '阶梯');
    return t(isZh, 'Numeric', '数字');
  };

  const pageLabel = (p: IslandPage) => {
    if (p === 'quota') return t(isZh, 'Quota', '额度');
    if (p === 'usage') return t(isZh, 'Usage', '用量');
    return t(isZh, 'Overview', '总览');
  };

  const showGlow = cfg.islandGlow && !expanded && (cfg.islandSweepAlways || hovered || worstLevel !== 'none');

  if (!expanded) {
    const showFigs = !cfg.islandIconsOnly || hovered;
    const stripProviders = providers.slice(0, 2);
    return (
      <div data-passthrough
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
        }}
      >
        <div
          onMouseEnter={() => {
            setHovered(true);
            if (cfg.islandOpensOnHover) openPanel();
          }}
          onMouseLeave={() => setHovered(false)}
          onClick={openPanel}
          style={{
            position: 'relative',
            padding: 1.5,
            borderRadius: '0 0 20px 20px',
            overflow: 'hidden',
            cursor: 'pointer',
            boxShadow: showGlow ? `0 2px 10px ${glowColor}55` : 'none',
            transition: 'all 0.28s var(--ease-strong)',
          }}
        >
          {showGlow && (
            <div
              className="qb-glow-spin"
              style={{
                position: 'absolute',
                inset: -40,
                background: `conic-gradient(from 0deg, transparent 0deg, ${glowColor} 70deg, transparent 140deg, ${glowColor}88 240deg, transparent 320deg)`,
              }}
            />
          )}
          <div
            style={{
              position: 'relative',
              background: '#000000',
              borderRadius: '0 0 18.5px 18.5px',
              padding: showFigs ? '7px 14px' : '7px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              minHeight: 34,
              color: '#fff',
            }}
          >
            {stripProviders.map((id, idx) => {
              const ph = state.phases[id];
              const snap = ph && (ph.kind === 'loaded' || ph.kind === 'stale') ? ph.snapshot : undefined;
              const h = selectHeadlineWindow(snap, cfg.headlineWindows[id]);
              const used = h?.usedPercent;
              const shown = used !== undefined ? shownPercent(used, cfg.meterMode) : undefined;
              const band = alertBand(used, cfg.alerts);
              return (
                <React.Fragment key={id}>
                  {idx === 1 && (
                    <div
                      style={{
                        width: 24,
                        height: 6,
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.08)',
                      }}
                    />
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ProviderGlyph id={id} size={15} onDark />
                    {showFigs && (
                      <>
                        <span
                          className="mono"
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: figureColor(band, '#fff'),
                          }}
                        >
                          {shown !== undefined ? formatPercent(shown) : '—'}
                        </span>
                        {h?.resetsAt && (
                          <span className="mono" style={{ fontSize: 10, color: 'rgba(255,255,255,0.42)' }}>
                            {formatTickTo(h.resetsAt)}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-passthrough
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
      }}
    >
      <div
        ref={panelRef}
        onMouseEnter={() => {
          if (leaveTimer.current) {
            window.clearTimeout(leaveTimer.current);
            leaveTimer.current = null;
          }
        }}
        onMouseLeave={scheduleClose}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey) cycleChart();
        }}
        style={{
          width: panelWidth,
          background: '#000000',
          borderRadius: '0 0 24px 24px',
          border: '1px solid rgba(255,255,255,0.14)',
          borderTop: 'none',
          padding: '0 22px',
          color: '#fff',
          display: 'flex',
          flexDirection: 'column',
          animation: 'qb-detail-in 0.28s var(--ease-strong)',
        }}
      >
        {/* Header */}
        <div
          style={{
            height: 36,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            color: 'rgba(255,255,255,0.72)',
          }}
        >
          <img
            src="./logos/quotabar-mark.png"
            alt=""
            style={{ width: 14, height: 14, filter: 'brightness(0) invert(1)', opacity: 0.85 }}
          />
          <span className="wordmark" style={{ fontSize: 12.5, fontWeight: 700 }}>
            QuotaBar
          </span>
          <div style={{ flex: 1 }} />
          {page === 'overview' && (
            <button
              className="qb-icon-btn"
              title={t(isZh, 'Share usage card', '分享用量卡片')}
              onClick={() => void window.quotabar?.openShareStudio()}
            >
              <Share2 size={12} />
            </button>
          )}
        </div>

        {/* Body by Page */}
        <div style={{ padding: '10px 0 12px', minHeight: rows * (wide ? 124 : 104) }}>
          {page === 'overview' ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, padding: '8px 6px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="mono" style={{ fontSize: 10, color: 'rgba(255,255,255,0.48)', letterSpacing: '0.8px' }}>
                  {t(isZh, 'TODAY · LOCAL LOGS', '今日 · 本地会话日志')}
                </span>
                <span className="mono" style={{ fontSize: 32, fontWeight: 600, color: '#fff' }}>
                  {formatMoney(state.cost.todayUSD, cfg.currency, state.currencyRates)}
                </span>
                <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.55)' }}>
                  {formatCompactTokens(state.cost.todayTokens)} tokens · {t(isZh, '30d', '30 天')}{' '}
                  {formatMoney(state.cost.windowUSD, cfg.currency, state.currencyRates)}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 16 }}>
                {providers.map((id) => {
                  const ph = state.phases[id];
                  const snap = ph && (ph.kind === 'loaded' || ph.kind === 'stale') ? ph.snapshot : undefined;
                  const h = selectHeadlineWindow(snap, cfg.headlineWindows[id]);
                  const used = h?.usedPercent ?? 0;
                  const shown = h?.usedPercent !== undefined ? shownPercent(used, cfg.meterMode) : undefined;
                  return (
                    <div key={id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                      <div style={{ position: 'relative', width: 52, height: 52, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <ArcRing
                          size={52}
                          lineWidth={3.5}
                          fraction={(shown ?? 0) / 100}
                          color={h?.usedPercent !== undefined ? `#${usageRampHex(used)}` : 'rgba(255,255,255,0.2)'}
                        />
                        <div style={{ position: 'absolute' }}>
                          <ProviderGlyph id={id} size={22} onDark />
                        </div>
                      </div>
                      <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>
                        {shown !== undefined ? formatPercent(shown) : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: wide ? 24 : 28,
                position: 'relative',
              }}
            >
              {wide && (
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: 6,
                    bottom: 6,
                    width: 1,
                    background: 'linear-gradient(to bottom, transparent, rgba(255,255,255,0.08), transparent)',
                  }}
                />
              )}
              {[left, right].map((col, colIdx) => (
                <div key={colIdx} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {col.map((id) => (
                    <IslandProviderBlock
                      key={id}
                      id={id}
                      state={state}
                      page={page}
                      wide={wide}
                      isZh={isZh}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            height: 44,
            borderTop: '1px solid rgba(255,255,255,0.07)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <button
            className="qb-icon-btn"
            title={t(isZh, 'Settings', '设置')}
            onClick={() => void window.quotabar?.openSettings('presentation')}
          >
            <Settings size={12} />
          </button>

          <button
            onClick={cycleChart}
            style={{
              border: 'none',
              borderRadius: 6,
              padding: '3px 8px',
              background: 'rgba(255,255,255,0.08)',
              color: 'rgba(255,255,255,0.78)',
              fontSize: 10.5,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            {chartLabel(cfg.islandChart)}
          </button>

          <button
            onClick={() => void updateConfig({ meterMode: cfg.meterMode === 'remaining' ? 'used' : 'remaining' })}
            style={{
              border: 'none',
              borderRadius: 6,
              padding: '3px 8px',
              background: 'rgba(255,255,255,0.08)',
              color: 'rgba(255,255,255,0.78)',
              fontSize: 10.5,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            {cfg.meterMode === 'remaining' ? t(isZh, 'Remaining', '剩余') : t(isZh, 'Used', '已用')}
          </button>

          <div style={{ flex: 1 }} />

          {/* Page switcher pills */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {PAGES.map((p) => {
              const active = p === page;
              return (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  style={{
                    border: 'none',
                    borderRadius: 999,
                    padding: '3px 8px',
                    background: active ? 'rgba(255,255,255,0.16)' : 'transparent',
                    color: active ? '#fff' : 'rgba(255,255,255,0.45)',
                    fontSize: 10.5,
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                  }}
                >
                  {pageLabel(p)}
                </button>
              );
            })}
          </div>

          <div style={{ flex: 1 }} />

          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: 'rgba(255,255,255,0.45)' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: PALETTE.live }} />
            <span>{t(isZh, 'Synced', '已同步')}</span>
          </span>

          <button
            className="qb-icon-btn"
            title={t(isZh, 'Refresh everything', '全部刷新')}
            onClick={() => void window.quotabar?.refreshAll()}
          >
            <RefreshCw size={12} className={state.isForceRefreshing ? 'qb-spin' : undefined} />
          </button>
        </div>
      </div>
    </div>
  );
}

function IslandProviderBlock({
  id,
  state,
  page,
  wide,
  isZh,
}: {
  id: ProviderID;
  state: AppStateSnapshot;
  page: IslandPage;
  wide: boolean;
  isZh: boolean;
}) {
  const cfg = state.config;
  const meta = PROVIDER_MAP[id];
  const ph = state.phases[id];
  const snap = ph && (ph.kind === 'loaded' || ph.kind === 'stale') ? ph.snapshot : undefined;
  const windows = (snap?.windows ?? []).filter((w) => w.usedPercent !== undefined).slice(0, 2);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, height: 22 }}>
        <ProviderGlyph id={id} size={15} onDark />
        <span style={{ fontSize: 12.5, fontWeight: 600, color: '#fff' }}>
          {isZh ? meta.nameZh : meta.nameEn}
        </span>
        {snap?.planName && <PlanChips labels={[snap.planName]} />}
      </div>

      {page === 'usage' ? (
        <div
          style={{
            height: wide ? 102 : 76,
            borderRadius: 10,
            background: 'rgba(255,255,255,0.05)',
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {meta.costSource ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>{t(isZh, 'Today', '今日')}</span>
                <span className="mono" style={{ color: '#fff', fontWeight: 600 }}>
                  {formatMoney(state.cost.periods.today.bySource[meta.costSource] ?? 0, cfg.currency, state.currencyRates)}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 34 }}>
                {state.cost.daily.slice(-14).map((d) => {
                  const v = d.bySource[meta.costSource!] ?? 0;
                  const peak = Math.max(1, ...state.cost.daily.slice(-14).map((x) => x.bySource[meta.costSource!] ?? 0));
                  return (
                    <div
                      key={d.day}
                      style={{
                        flex: 1,
                        height: v > 0 ? Math.max(3, Math.round((v / peak) * 32)) : 2,
                        borderRadius: 1.5,
                        background: `#${COST_SOURCE_META[meta.costSource!].accentHex}`,
                        opacity: v > 0 ? 0.9 : 0.16,
                      }}
                    />
                  );
                })}
              </div>
            </>
          ) : (
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>
              {t(isZh, 'No local CLI logs for this provider.', '该服务商无本地 CLI 会话日志。')}
            </span>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: windows.length > 1 ? '1fr 1fr' : '1fr', gap: 8 }}>
          {windows.length === 0 ? (
            <div
              style={{
                height: wide ? 102 : 76,
                borderRadius: 10,
                background: 'rgba(255,255,255,0.05)',
                padding: 10,
                display: 'flex',
                alignItems: 'center',
                fontSize: 11.5,
                color: 'rgba(255,255,255,0.65)',
              }}
            >
              {snap?.windows[0]?.detail || t(isZh, 'No reading', '暂无读数')}
            </div>
          ) : (
            windows.map((w) => (
              <IslandQuotaTile
                key={w.id}
                window={w}
                accentHex={meta.accentHex}
                state={state}
                wide={wide}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

function IslandQuotaTile({
  window: w,
  accentHex,
  state,
  wide,
}: {
  window: UsageWindow;
  accentHex: string;
  state: AppStateSnapshot;
  wide: boolean;
}) {
  const cfg = state.config;
  const used = w.usedPercent ?? 0;
  const shown = shownPercent(used, cfg.meterMode);
  const band = alertBand(used, cfg.alerts);
  const fColor = figureColor(band, '#fff');
  const label = shortWindowLabel(w.windowSeconds) || w.scope || w.title;

  return (
    <div
      style={{
        height: wide ? 102 : 76,
        borderRadius: 10,
        background: 'rgba(255,255,255,0.05)',
        padding: wide ? '12px 13px' : '9px 10px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span className="mono" style={{ fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.52)' }}>
          {label}
        </span>
        {cfg.islandChart !== 'ring' && (
          <span className="mono" style={{ fontSize: wide ? 20 : 15, fontWeight: 600, color: fColor }}>
            {formatPercent(shown)}
          </span>
        )}
      </div>

      {cfg.islandChart === 'ring' ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <ArcRing size={wide ? 42 : 30} lineWidth={3.5} fraction={shown / 100} color={`#${accentHex}`} />
          <span className="mono" style={{ fontSize: wide ? 22 : 16, fontWeight: 600, color: fColor }}>
            {formatPercent(shown)}
          </span>
        </div>
      ) : cfg.islandChart === 'numeric' ? (
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)' }}>{w.title}</div>
      ) : (
        <Meter
          percent={shown}
          tint={`#${accentHex}`}
          style={cfg.islandChart === 'stepped' ? 'stepped' : 'continuous'}
          height={wide ? 6 : 4}
        />
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.4)' }}>
          {w.resetsAt ? `↻ ${formatTickTo(w.resetsAt)}` : '—'}
        </span>
      </div>
    </div>
  );
}
