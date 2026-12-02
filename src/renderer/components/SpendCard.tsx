import React, { useState } from 'react';
import { Check, ChevronDown, Copy, Info, Share2 } from 'lucide-react';
import { COST_SOURCE_META } from '../../shared/providers';
import { formatCompactTokens, formatMoney, t } from '../../shared/format';
import type { AppStateSnapshot, CostSource, SpendMetric, SpendPeriod } from '../../shared/types';

function describeArcSector(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startFrac: number,
  endFrac: number,
  gapPx = 1.6
): string {
  const full = endFrac - startFrac >= 0.999;
  const gapRad = full ? 0 : gapPx / outerR;
  const a0 = startFrac * Math.PI * 2 - Math.PI / 2 + gapRad / 2;
  const a1 = endFrac * Math.PI * 2 - Math.PI / 2 - gapRad / 2;
  if (a1 <= a0) return '';
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const x0o = cx + Math.cos(a0) * outerR;
  const y0o = cy + Math.sin(a0) * outerR;
  const x1o = cx + Math.cos(a1) * outerR;
  const y1o = cy + Math.sin(a1) * outerR;
  const x1i = cx + Math.cos(a1) * innerR;
  const y1i = cy + Math.sin(a1) * innerR;
  const x0i = cx + Math.cos(a0) * innerR;
  const y0i = cy + Math.sin(a0) * innerR;
  return [
    `M ${x0o.toFixed(2)} ${y0o.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${large} 1 ${x1o.toFixed(2)} ${y1o.toFixed(2)}`,
    `L ${x1i.toFixed(2)} ${y1i.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${large} 0 ${x0i.toFixed(2)} ${y0i.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function SpendCard({
  state,
  isZh,
  onSetMetric,
  onShare,
  onCopyNotice,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  onSetMetric: (m: SpendMetric) => void;
  onShare: () => void;
  onCopyNotice: (msg: string) => void;
}) {
  const [period, setPeriod] = useState<SpendPeriod>('today');
  const [metricOpen, setMetricOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [hoveredSource, setHoveredSource] = useState<CostSource | null>(null);

  const cfg = state.config;
  const metric = cfg.spendMetric;
  const spend = state.cost.periods[period];

  const metricLabel = (m: SpendMetric) => {
    if (m === 'cost') return t(isZh, 'Cost', '花费');
    if (m === 'tokens') return t(isZh, 'Tokens', 'Token');
    return t(isZh, 'Cost / MTok', '每百万 token 花费');
  };

  const periodLabel = (p: SpendPeriod) => {
    if (p === 'today') return t(isZh, 'Today', '今日');
    if (p === 'yesterday') return t(isZh, 'Yesterday', '昨日');
    return t(isZh, `${state.cost.windowDays} days`, `${state.cost.windowDays} 天`);
  };

  const sources: CostSource[] = ['claudeCode', 'codexCLI', 'openCode'];
  const slices = sources
    .map((src) => {
      const usd = spend.bySource[src] ?? 0;
      const tokens = cfg.tokenCounting === 'all' ? spend.tokensBySource[src] ?? 0 : spend.billableBySource[src] ?? 0;
      if (metric === 'cost') {
        if (usd <= 0) return null;
        return { source: src, value: usd, label: formatMoney(usd, cfg.currency, state.currencyRates) };
      }
      if (metric === 'tokens') {
        if (tokens <= 0) return null;
        return { source: src, value: tokens, label: formatCompactTokens(tokens) };
      }
      if (usd <= 0 || tokens <= 0) return null;
      const rate = (usd / tokens) * 1_000_000;
      return { source: src, value: rate, label: formatMoney(rate, cfg.currency, state.currencyRates) };
    })
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .sort((a, b) => b.value - a.value);

  const totalValue = Math.max(0.000001, slices.reduce((acc, s) => acc + s.value, 0));
  let cursor = 0;
  const arcs = slices.map((s) => {
    const share = Math.max(s.value / totalValue, 0.015);
    const from = cursor;
    cursor = Math.min(1, cursor + share);
    return { slice: s, from, to: cursor };
  });

  // Centre figure
  const totalTokens = cfg.tokenCounting === 'all' ? spend.tokens : spend.billableTokens;
  let centreValue = formatMoney(spend.usd, cfg.currency, state.currencyRates, true);
  let centreUnit = t(isZh, 'spent', '花费');
  if (metric === 'tokens') {
    const compact = formatCompactTokens(totalTokens);
    const suffix = compact.slice(-1);
    const map: Record<string, string> = {
      T: t(isZh, 'trillion', '万亿'),
      B: t(isZh, 'billion', '十亿'),
      M: t(isZh, 'million', '百万'),
      k: t(isZh, 'thousand', '千'),
    };
    if (map[suffix]) {
      centreValue = compact.slice(0, -1);
      centreUnit = map[suffix];
    } else {
      centreValue = compact;
      centreUnit = 'tokens';
    }
  } else if (metric === 'costPerMillion') {
    const rate = totalTokens > 0 ? (spend.usd / totalTokens) * 1_000_000 : 0;
    centreValue = formatMoney(rate, cfg.currency, state.currencyRates);
    centreUnit = 'MTok';
  }

  const hoveredModels = hoveredSource ? spend.models.filter((m) => m.source === hoveredSource) : [];

  const copySummary = () => {
    const summaryText = `QuotaBar · ${periodLabel(period)}: ${formatMoney(spend.usd, cfg.currency, state.currencyRates)} · ${formatCompactTokens(totalTokens)} tokens`;
    navigator.clipboard?.writeText(summaryText).catch(() => {});
    onCopyNotice(t(isZh, 'Copied to clipboard', '已复制到剪贴板'));
  };

  return (
    <div
      style={{
        background: 'rgba(255,255,255,0.05)',
        borderRadius: 12,
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        position: 'relative',
      }}
    >
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', height: 26 }}>
        <div style={{ position: 'relative' }}>
          <button
            onClick={() => {
              setMetricOpen((o) => !o);
              setInfoOpen(false);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '0 8px',
              marginLeft: -8,
              height: 26,
              borderRadius: 6,
              border: 'none',
              background: metricOpen ? 'rgba(255,255,255,0.10)' : 'transparent',
              color: '#fff',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span>{metricLabel(metric)}</span>
            <ChevronDown
              size={11}
              style={{
                color: 'rgba(255,255,255,0.5)',
                transform: metricOpen ? 'rotate(180deg)' : undefined,
                transition: 'transform 0.16s ease',
              }}
            />
          </button>

          {metricOpen && (
            <div
              style={{
                position: 'absolute',
                top: 30,
                left: -8,
                width: 192,
                background: '#19191b',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 9,
                padding: 5,
                zIndex: 30,
                boxShadow: '0 10px 28px rgba(0,0,0,0.65)',
              }}
            >
              {(['cost', 'tokens', 'costPerMillion'] as SpendMetric[]).map((opt) => (
                <button
                  key={opt}
                  onClick={() => {
                    onSetMetric(opt);
                    setMetricOpen(false);
                  }}
                  style={{
                    width: '100%',
                    height: 28,
                    padding: '0 8px',
                    border: 'none',
                    borderRadius: 6,
                    background: opt === metric ? 'rgba(255,255,255,0.1)' : 'transparent',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: opt === metric ? 600 : 400,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ width: 12, display: 'inline-flex' }}>
                    {opt === metric && <Check size={11} />}
                  </span>
                  <span>{metricLabel(opt)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div style={{ flex: 1 }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, position: 'relative' }}>
          <button
            className="qb-icon-btn"
            style={{ width: 26, height: 26 }}
            title={t(isZh, 'About these figures', '数据来源说明')}
            onClick={() => {
              setInfoOpen((o) => !o);
              setMetricOpen(false);
            }}
          >
            <Info size={13} />
          </button>
          <button
            className="qb-icon-btn"
            style={{ width: 26, height: 26 }}
            title={t(isZh, 'Share usage card', '分享用量卡片')}
            onClick={onShare}
          >
            <Share2 size={13} />
          </button>
          <button
            className="qb-icon-btn"
            style={{ width: 26, height: 26 }}
            title={t(isZh, 'Copy summary', '复制摘要')}
            onClick={copySummary}
          >
            <Copy size={13} />
          </button>

          {infoOpen && (
            <div
              style={{
                position: 'absolute',
                top: 30,
                right: 0,
                width: 240,
                padding: 11,
                background: '#19191b',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 9,
                fontSize: 11.5,
                lineHeight: 1.45,
                color: 'rgba(255,255,255,0.82)',
                zIndex: 30,
                boxShadow: '0 10px 28px rgba(0,0,0,0.65)',
              }}
            >
              {t(
                isZh,
                'From local session logs: Claude Code, Codex, OpenCode. Dollars are estimates at list prices.',
                '来自本地会话日志：Claude Code、Codex、OpenCode。金额按公开价格估算，并非账单。'
              )}
            </div>
          )}
        </div>
      </div>

      {/* Period segmented bar */}
      <div
        style={{
          display: 'flex',
          gap: 2,
          padding: 2,
          borderRadius: 9,
          background: 'rgba(255,255,255,0.06)',
        }}
      >
        {(['today', 'yesterday', 'window'] as SpendPeriod[]).map((opt) => {
          const active = opt === period;
          return (
            <button
              key={opt}
              onClick={() => setPeriod(opt)}
              style={{
                flex: 1,
                border: 'none',
                borderRadius: 7,
                padding: '5px 0',
                fontSize: 11,
                fontWeight: active ? 600 : 500,
                color: active ? '#fff' : 'rgba(255,255,255,0.5)',
                background: active ? 'rgba(255,255,255,0.13)' : 'transparent',
                cursor: 'pointer',
                transition: 'background 0.16s ease, color 0.16s ease',
              }}
            >
              {periodLabel(opt)}
            </button>
          );
        })}
      </div>

      {/* Body: Donut ring + legend */}
      {!state.logsReady && slices.length === 0 ? (
        <div
          style={{
            height: 92,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            color: 'rgba(255,255,255,0.5)',
          }}
        >
          {t(isZh, 'Reading local session logs…', '正在读取本地会话日志…')}
        </div>
      ) : slices.length === 0 ? (
        <div
          style={{
            height: 92,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            color: 'rgba(255,255,255,0.45)',
          }}
        >
          {t(isZh, 'Nothing logged in this period.', '这段时间没有记录。')}
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {/* 104x104 Donut ring */}
          <div style={{ position: 'relative', width: 104, height: 104, flexShrink: 0 }}>
            <svg width="104" height="104" viewBox="0 0 104 104">
              {arcs.map(({ slice, from, to }) => {
                const d = describeArcSector(52, 52, 50, 32, from, to, 1.8);
                return (
                  <path
                    key={slice.source}
                    d={d}
                    fill={`#${COST_SOURCE_META[slice.source].accentHex}`}
                    opacity={hoveredSource && hoveredSource !== slice.source ? 0.45 : 1}
                    style={{ transition: 'opacity 0.15s ease' }}
                  />
                );
              })}
            </svg>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
              }}
            >
              <span className="mono" style={{ fontSize: 14.5, fontWeight: 600, color: '#fff', lineHeight: 1.1 }}>
                {centreValue}
              </span>
              <span style={{ fontSize: 9, fontWeight: 500, color: 'rgba(255,255,255,0.45)', marginTop: 1 }}>
                {centreUnit}
              </span>
            </div>
          </div>

          {/* CLI Legend */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 7, position: 'relative' }}>
            {slices.map((s) => (
              <div
                key={s.source}
                onMouseEnter={() => setHoveredSource(s.source)}
                onMouseLeave={() => setHoveredSource(null)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '2px 4px',
                  margin: '0 -4px',
                  borderRadius: 5,
                  background: hoveredSource === s.source ? 'rgba(255,255,255,0.06)' : 'transparent',
                  cursor: 'default',
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: `#${COST_SOURCE_META[s.source].accentHex}`,
                    flexShrink: 0,
                  }}
                />
                <span style={{ fontSize: 11.5, fontWeight: 500, color: '#fff', whiteSpace: 'nowrap' }}>
                  {COST_SOURCE_META[s.source].displayName}
                </span>
                <div style={{ flex: 1 }} />
                <span className="mono" style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)' }}>
                  {s.label}
                </span>
              </div>
            ))}

            {/* Hover model breakdown tooltip */}
            {hoveredSource && hoveredModels.length > 0 && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  marginTop: 6,
                  minWidth: 215,
                  background: '#161618',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: 9,
                  padding: '8px 10px',
                  zIndex: 40,
                  boxShadow: '0 10px 26px rgba(0,0,0,0.7)',
                  pointerEvents: 'none',
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.55)', marginBottom: 6 }}>
                  {COST_SOURCE_META[hoveredSource].displayName} · {periodLabel(period)}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {hoveredModels.slice(0, 5).map((m) => (
                    <div key={m.model} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10.5 }}>
                      <span
                        className="mono"
                        style={{
                          color: 'rgba(255,255,255,0.85)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          maxWidth: 120,
                        }}
                      >
                        {m.model}
                      </span>
                      <div style={{ flex: 1 }} />
                      <span className="mono" style={{ color: 'rgba(255,255,255,0.65)' }}>
                        {formatMoney(m.usd, cfg.currency, state.currencyRates)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
