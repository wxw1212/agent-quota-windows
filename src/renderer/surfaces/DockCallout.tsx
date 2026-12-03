import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BarChart3, List, RefreshCw } from 'lucide-react';
import { COST_SOURCE_META, PROVIDER_MAP } from '../../shared/providers';
import { formatCompactTokens, formatMoney, t } from '../../shared/format';
import type { AppStateSnapshot, ProviderID, QuotaConfig } from '../../shared/types';
import { PlanChips, ProviderGlyph, QuotaRow, ServiceStatusMark } from '../components/Primitives';

export function DockCallout({
  state,
  isZh,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const [provider, setProvider] = useState<ProviderID | null>(state.config.selected ?? state.config.enabled[0] ?? 'claude');
  const [flipped, setFlipped] = useState(false);
  const [range, setRange] = useState<7 | 14 | 30>(14);
  const cardRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!window.quotabar) return;
    return window.quotabar.onDockCalloutUpdate(({ provider: p }) => {
      setProvider(p);
      setFlipped(false);
    });
  }, []);

  const meta = provider ? PROVIDER_MAP[provider] : undefined;
  const phase = provider ? state.phases[provider] : undefined;
  const snap = phase && (phase.kind === 'loaded' || phase.kind === 'stale') ? phase.snapshot : undefined;
  const status = provider ? state.serviceStatus[provider] : undefined;
  const windowsCount = snap?.windows.length ?? 0;

  // Measure the card's true unclipped height (accounting for scrollable body and DPI scaling)
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || !window.quotabar) return;
    const report = () => {
      const body = bodyRef.current;
      const overflowDelta = body ? Math.max(0, body.scrollHeight - body.clientHeight) : 0;
      const naturalH = Math.ceil(card.getBoundingClientRect().height + overflowDelta) + 2;
      if (naturalH > 40) void window.quotabar.resizeDockCallout(naturalH);
    };
    report();
    const raf = window.requestAnimationFrame(report);
    const ro = new ResizeObserver(report);
    ro.observe(card);
    if (bodyRef.current) ro.observe(bodyRef.current);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [provider, flipped, range, windowsCount, phase?.kind, state.config.meterStyle, state.config.meterMode, state.tick]);

  if (!provider || !meta) return null;
  const name = isZh ? meta.nameZh : meta.nameEn;

  const recentDays = state.cost.daily.slice(-range);
  const peak = Math.max(1, ...recentDays.map((d) => (meta.costSource ? d.bySource[meta.costSource] ?? 0 : 0)));

  return (
    <div
      data-passthrough
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        ref={cardRef}
        onMouseEnter={() => void window.quotabar?.setDockCalloutHovered(true)}
        onMouseLeave={() => void window.quotabar?.setDockCalloutHovered(false)}
        style={{
          width: '100%',
          maxHeight: '100vh',
          background: '#000000',
          borderRadius: 12,
          border: '1px solid rgba(255,255,255,0.12)',
          padding: '12px 13px 13px',
          color: '#fff',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
          <ProviderGlyph id={provider} size={15} onDark />
          <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {name}
          </span>
          {snap?.planName && <PlanChips labels={[snap.planName]} />}
          <div style={{ flex: 1 }} />
          {status && <ServiceStatusMark status={status} isZh={isZh} />}
          <button
            className="qb-icon-btn"
            title={t(isZh, 'Refresh', '刷新')}
            onClick={() => void window.quotabar?.refreshProvider(provider)}
          >
            <RefreshCw size={11} className={state.loadingProviders.includes(provider) ? 'qb-spin' : undefined} />
          </button>
          {meta.costSource && (
            <button
              className="qb-icon-btn"
              title={flipped ? t(isZh, 'Show quota', '显示额度') : t(isZh, 'Show usage', '显示用量')}
              onClick={() => setFlipped((f) => !f)}
            >
              {flipped ? <List size={12} /> : <BarChart3 size={12} />}
            </button>
          )}
        </div>

        {/* Body */}
        {!flipped ? (
          <div
            ref={bodyRef}
            className="scroll-hidden"
            style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', minHeight: 0 }}
          >
            {snap && snap.windows.length > 0 ? (
              snap.windows.map((w) => (
                <QuotaRow
                  key={w.id}
                  state={state}
                  id={provider}
                  window={w}
                  isZh={isZh}
                  onToggleMode={() =>
                    void updateConfig({ meterMode: state.config.meterMode === 'remaining' ? 'used' : 'remaining' })
                  }
                  onToggleResetFormat={() =>
                    void updateConfig({
                      resetTimeFormat: state.config.resetTimeFormat === 'countdown' ? 'exact' : 'countdown',
                    })
                  }
                />
              ))
            ) : phase?.kind === 'loading' ? (
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>
                {t(isZh, 'Reading quota…', '正在读取额度…')}
              </span>
            ) : phase?.kind === 'failed' || phase?.kind === 'notice' ? (
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', lineHeight: 1.45 }}>
                {phase.message}
              </span>
            ) : (
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>
                {t(isZh, 'No quota windows reported.', '暂无额度数据。')}
              </span>
            )}
          </div>
        ) : meta.costSource ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <div>
                <div className="mono" style={{ fontSize: 9, color: 'rgba(255,255,255,0.48)' }}>
                  {t(isZh, 'TODAY', '今天')}
                </div>
                <div className="mono" style={{ fontSize: 14, fontWeight: 600 }}>
                  {formatCompactTokens(state.cost.periods.today.tokensBySource[meta.costSource] ?? 0)}
                </div>
              </div>
              <div>
                <div className="mono" style={{ fontSize: 9, color: 'rgba(255,255,255,0.48)' }}>
                  {range}D
                </div>
                <div className="mono" style={{ fontSize: 14, fontWeight: 600 }}>
                  {formatCompactTokens(recentDays.reduce((s, d) => s + (d.bySource[meta.costSource!] ?? 0), 0))}
                </div>
              </div>
              <div>
                <div className="mono" style={{ fontSize: 9, color: 'rgba(255,255,255,0.48)' }}>
                  {t(isZh, 'COST', '花费')}
                </div>
                <div className="mono" style={{ fontSize: 14, fontWeight: 600 }}>
                  {formatMoney(
                    recentDays.reduce((s, d) => s + (d.usdBySource[meta.costSource!] ?? 0), 0),
                    state.config.currency,
                    state.currencyRates,
                    true
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 64 }}>
              {recentDays.map((d) => {
                const v = d.bySource[meta.costSource!] ?? 0;
                return (
                  <div
                    key={d.day}
                    title={`${d.day} · ${formatCompactTokens(v)} tokens`}
                    style={{
                      flex: 1,
                      height: `${Math.max(8, Math.round((v / peak) * 100))}%`,
                      borderRadius: 2,
                      background: `#${COST_SOURCE_META[meta.costSource!].accentHex}`,
                      opacity: v > 0 ? 0.9 : 0.16,
                    }}
                  />
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="mono" style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.4)' }}>
                {t(isZh, `Last ${range} days`, `最近 ${range} 天`)}
              </span>
              <div style={{ display: 'flex', gap: 3 }}>
                {([7, 14, 30] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    className="mono"
                    style={{
                      border: 'none',
                      borderRadius: 4,
                      padding: '2px 5px',
                      fontSize: 9,
                      fontWeight: 700,
                      background: r === range ? 'rgba(255,255,255,0.16)' : 'transparent',
                      color: r === range ? '#fff' : 'rgba(255,255,255,0.45)',
                      cursor: 'pointer',
                    }}
                  >
                    {r}d
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
