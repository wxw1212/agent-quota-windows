import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Share2 } from 'lucide-react';
import { COST_SOURCE_META, PROVIDER_MAP } from '../../shared/providers';
import { formatCompactTokens, formatMoney, t } from '../../shared/format';
import { PALETTE } from '../../shared/usageRamp';
import type { AppStateSnapshot, CostSource, DailyCost, ProviderID } from '../../shared/types';
import { ProviderGlyph } from '../components/Primitives';
import { GlassSegmented, SettingsCard } from './SettingsPrimitives';

export function UsagePane({ state, isZh }: { state: AppStateSnapshot; isZh: boolean }) {
  const [tab, setTab] = useState<'heatmap' | 'volume'>('heatmap');
  const [scope, setScope] = useState<'all' | CostSource>('all');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const cfg = state.config;
  const days = state.cost.daily;

  const dayTokens = (d: DailyCost) => (scope === 'all' ? d.tokens : d.bySource[scope] ?? 0);

  const { totalTokens, activeDays, quantiles, sourceTotals, modelRows } = useMemo(() => {
    const vals = days.map((d) => dayTokens(d)).filter((v) => v > 0).sort((a, b) => a - b);
    const q = [0.15, 0.35, 0.6, 0.8, 0.93].map((p) => vals[Math.floor(p * vals.length)] ?? 1);
    const total = days.reduce((s, d) => s + dayTokens(d), 0);
    const active = vals.length;

    const srcTot: Record<CostSource, number> = { claudeCode: 0, codexCLI: 0, openCode: 0 };
    const mMap = new Map<string, { model: string; source: CostSource; tokens: number; usd: number }>();

    for (const d of days) {
      for (const s of ['claudeCode', 'codexCLI', 'openCode'] as CostSource[]) {
        srcTot[s] += d.bySource[s] ?? 0;
      }
      for (const [m, info] of Object.entries(d.byModel)) {
        if (scope !== 'all' && info.source !== scope) continue;
        const cur = mMap.get(m) ?? { model: m, source: info.source, tokens: 0, usd: 0 };
        cur.tokens += info.tokens;
        cur.usd += info.usd;
        mMap.set(m, cur);
      }
    }
    return {
      totalTokens: total,
      activeDays: active,
      quantiles: q,
      sourceTotals: srcTot,
      modelRows: Array.from(mMap.values()).sort((a, b) => b.tokens - a.tokens),
    };
  }, [days, scope]);

  const opacityFor = (v: number): number => {
    if (v <= 0) return 0.07;
    if (v <= quantiles[0]) return 0.24;
    if (v <= quantiles[1]) return 0.38;
    if (v <= quantiles[2]) return 0.54;
    if (v <= quantiles[3]) return 0.7;
    if (v <= quantiles[4]) return 0.85;
    return 1;
  };

  const leadingSource = (d: DailyCost): CostSource | null => {
    let best: CostSource | null = null;
    let bestV = 0;
    for (const s of ['claudeCode', 'codexCLI', 'openCode'] as CostSource[]) {
      const v = d.bySource[s] ?? 0;
      if (v > bestV) {
        bestV = v;
        best = s;
      }
    }
    return best;
  };

  // Group into 7-day columns (53 weeks)
  const weeks: Array<Array<DailyCost | null>> = [];
  if (days.length > 0) {
    const firstDow = new Date(days[0].day).getDay();
    const padded: Array<DailyCost | null> = [...Array(firstDow).fill(null), ...days];
    for (let i = 0; i < padded.length; i += 7) {
      weeks.push(padded.slice(i, i + 7));
    }
  }

  const allSourcesTotal = Math.max(1, sourceTotals.claudeCode + sourceTotals.codexCLI + sourceTotals.openCode);
  const selectedObj = selectedDay ? days.find((d) => d.day === selectedDay) : null;
  const displayTok = selectedObj ? dayTokens(selectedObj) : totalTokens;
  const compactStr = formatCompactTokens(displayTok);
  const compactSuffix = /[A-Za-z]$/.test(compactStr) ? compactStr.slice(-1).toUpperCase() : '';
  const compactNum = compactSuffix ? compactStr.slice(0, -1) : compactStr;

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <GlassSegmented
          maxWidth={200}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'heatmap', label: t(isZh, 'Heatmap', '热力图') },
            { value: 'volume', label: t(isZh, 'Volume', '数据量') },
          ]}
        />
        <button className="qb-glass-btn" onClick={() => void window.quotabar?.openShareStudio()}>
          <Share2 size={12} />
          <span>{t(isZh, 'Share usage card', '分享用量卡片')}</span>
        </button>
      </div>

      {tab === 'heatmap' ? (
        <>
          <SettingsCard title={t(isZh, `${new Date().getFullYear()} heatmap`, `${new Date().getFullYear()} 年热力图`)}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div className="mono" style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.8px', color: 'var(--settings-text-secondary)' }}>
                  {selectedObj ? selectedObj.day : `${new Date().getFullYear()} TOKEN`}
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <span className="mono" style={{ fontSize: 30, fontWeight: 600, color: 'var(--settings-text)' }}>
                    {compactNum}
                  </span>
                  {compactSuffix && (
                    <span className="mono" style={{ fontSize: 15, fontWeight: 600, color: 'var(--settings-text-secondary)' }}>
                      {compactSuffix}
                    </span>
                  )}
                  <span style={{ fontSize: 12, color: 'var(--settings-text-secondary)', marginLeft: 8 }}>
                    {selectedObj
                      ? formatMoney(selectedObj.usd, cfg.currency, state.currencyRates)
                      : t(isZh, `${activeDays} active days`, `${activeDays} 个活跃日`)}
                  </span>
                </div>
              </div>

              {/* CLI filter chips */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(['claudeCode', 'codexCLI', 'openCode'] as CostSource[]).map((src) => {
                  const pct = Math.round((sourceTotals[src] / allSourcesTotal) * 100);
                  const active = scope === src;
                  return (
                    <button
                      key={src}
                      onClick={() => setScope(active ? 'all' : src)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: 'none',
                        cursor: 'pointer',
                        background: active ? `#${COST_SOURCE_META[src].accentHex}2a` : 'var(--settings-surface)',
                        color: active ? 'var(--settings-text)' : 'var(--settings-text-secondary)',
                        fontSize: 11,
                      }}
                    >
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: `#${COST_SOURCE_META[src].accentHex}`,
                        }}
                      />
                      <span className="mono">
                        {COST_SOURCE_META[src].displayName} {pct}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 53-week GitHub-style heatmap grid — responsive fit with zero horizontal overflow */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
                gap: 2,
                width: '100%',
              }}
            >
              {weeks.map((week, wi) => (
                <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {week.map((day, di) => {
                    if (!day) return <div key={di} style={{ width: '100%', aspectRatio: '1 / 1' }} />;
                    const tok = dayTokens(day);
                    const lead = scope === 'all' ? leadingSource(day) : scope;
                    const hex = lead && tok > 0 ? `#${COST_SOURCE_META[lead].accentHex}` : undefined;
                    const op = opacityFor(tok);
                    const isSel = selectedDay === day.day;
                    return (
                      <div
                        key={day.day}
                        onClick={() => setSelectedDay(isSel ? null : day.day)}
                        title={`${day.day} · ${formatCompactTokens(tok)} tokens · ${formatMoney(day.usd, cfg.currency, state.currencyRates)}`}
                        style={{
                          width: '100%',
                          aspectRatio: '1 / 1',
                          borderRadius: 2,
                          background: hex ?? 'var(--settings-text)',
                          opacity: hex ? op : 0.07,
                          outline: isSel ? '1.5px solid var(--settings-text)' : undefined,
                          cursor: 'pointer',
                        }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </SettingsCard>

          <SettingsCard title={t(isZh, 'By model', '按模型')}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {modelRows.slice(0, 8).map((row) => {
                const share = Math.round((row.tokens / Math.max(1, totalTokens)) * 100);
                return (
                  <div key={row.model} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: `#${COST_SOURCE_META[row.source].accentHex}`,
                      }}
                    />
                    <span className="mono" style={{ fontWeight: 500, color: 'var(--settings-text)' }}>
                      {row.model}
                    </span>
                    <div style={{ flex: 1 }} />
                    <span className="mono" style={{ color: 'var(--settings-text-secondary)' }}>
                      {formatCompactTokens(row.tokens)} ({share}%)
                    </span>
                    <span className="mono" style={{ width: 76, textAlign: 'right', fontWeight: 600, color: 'var(--settings-text)' }}>
                      {formatMoney(row.usd, cfg.currency, state.currencyRates)}
                    </span>
                  </div>
                );
              })}
            </div>
          </SettingsCard>
        </>
      ) : (
        <SettingsCard title={t(isZh, 'Last 30 days volume', '近 30 天用量')}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <div>
              <div className="mono" style={{ fontSize: 10, color: 'var(--settings-text-secondary)' }}>
                {t(isZh, 'TODAY', '今日')}
              </div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>
                {formatMoney(state.cost.todayUSD, cfg.currency, state.currencyRates)}
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--settings-text-secondary)' }}>
                {formatCompactTokens(state.cost.todayTokens)} tokens
              </div>
            </div>
            <div>
              <div className="mono" style={{ fontSize: 10, color: 'var(--settings-text-secondary)' }}>
                {t(isZh, 'LAST 30 DAYS', '近 30 天')}
              </div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>
                {formatMoney(state.cost.windowUSD, cfg.currency, state.currencyRates)}
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--settings-text-secondary)' }}>
                {formatCompactTokens(state.cost.windowTokens)} tokens
              </div>
            </div>
            <div>
              <div className="mono" style={{ fontSize: 10, color: 'var(--settings-text-secondary)' }}>
                {t(isZh, 'DEDUPLICATED', '已去重回放')}
              </div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>
                {state.cost.deduplicated.toLocaleString()}
              </div>
              <div style={{ fontSize: 11, color: 'var(--settings-text-secondary)' }}>
                {t(isZh, 'replayed turns', '条重复会话记录')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 120, paddingTop: 12 }}>
            {days.slice(-30).map((d) => {
              const peak = Math.max(1, ...days.slice(-30).map((x) => x.usd));
              const lead = leadingSource(d) ?? 'claudeCode';
              return (
                <div
                  key={d.day}
                  title={`${d.day} · ${formatMoney(d.usd, cfg.currency, state.currencyRates)} · ${formatCompactTokens(d.tokens)} tokens`}
                  style={{
                    flex: 1,
                    height: `${Math.max(4, Math.round((d.usd / peak) * 100))}%`,
                    borderRadius: '3px 3px 0 0',
                    background: `#${COST_SOURCE_META[lead].accentHex}`,
                    opacity: d.usd > 0 ? 0.9 : 0.14,
                  }}
                />
              );
            })}
          </div>
        </SettingsCard>
      )}
    </>
  );
}

export function StatusPane({ state, isZh, isDark }: { state: AppStateSnapshot; isZh: boolean; isDark: boolean }) {
  const tracked: ProviderID[] = ['claude', 'codex', 'cursor', 'antigravity', 'deepseek', 'kimi', 'minimax', 'copilot', 'windsurf', 'manus'];

  const colorFor = (lvl: string) => {
    if (lvl === 'operational') return PALETTE.live;
    if (lvl === 'minor') return PALETTE.amber;
    if (lvl === 'maintenance') return '#0A84FF';
    return PALETTE.red;
  };

  return (
    <SettingsCard title={t(isZh, 'Public status pages (coding components)', '公开服务状态页（仅统计编程相关组件）')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {tracked.map((id, idx) => {
          const meta = PROVIDER_MAP[id];
          const status = state.serviceStatus[id];
          const name = isZh ? meta.nameZh : meta.nameEn;
          const color = status ? colorFor(status.level) : 'var(--settings-text-tertiary)';

          return (
            <div
              key={id}
              style={{
                borderTop: idx > 0 ? '1px solid var(--settings-surface-strong)' : undefined,
                paddingTop: idx > 0 ? 12 : 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ProviderGlyph id={id} size={16} onDark={isDark} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>{name}</span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 11,
                    color,
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: color }} />
                  <span>{status?.description || t(isZh, 'Not checked yet', '尚未检查')}</span>
                </span>
                <div style={{ flex: 1 }} />
                {meta.statusPageURL && (
                  <button
                    className="qb-glass-btn"
                    style={{ height: 24, minWidth: 0, padding: '0 8px', fontSize: 11 }}
                    onClick={() => void window.quotabar?.openExternal(meta.statusPageURL!)}
                  >
                    <span>{t(isZh, 'Page', '打开')}</span>
                    <ArrowUpRight size={11} />
                  </button>
                )}
              </div>

              {/* 30-day uptime strip */}
              {status?.uptime && status.uptime.length > 0 && (
                <div style={{ display: 'flex', gap: 2, height: 14 }}>
                  {status.uptime.map((u) => (
                    <div
                      key={u.date}
                      title={`${u.date} · ${u.events.length ? u.events.join(', ') : t(isZh, 'Operational', '正常')}`}
                      style={{
                        flex: 1,
                        borderRadius: 2,
                        background: colorFor(u.level),
                        opacity: u.level === 'operational' ? 0.85 : 1,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </SettingsCard>
  );
}
