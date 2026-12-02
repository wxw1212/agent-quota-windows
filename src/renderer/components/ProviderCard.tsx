import React, { useState } from 'react';
import { Activity, AlertCircle, ArrowUpRight, ChevronDown, Info, RotateCcw } from 'lucide-react';
import { selectPrimaryWindows } from '../../shared/defaults';
import { PROVIDER_MAP } from '../../shared/providers';
import {
  formatAge,
  formatCompactTokens,
  formatMoney,
  formatNativeAmount,
  formatTickTo,
  t,
} from '../../shared/format';
import { PALETTE } from '../../shared/usageRamp';
import type { AppStateSnapshot, ProviderID, SpendPeriod, UsageSnapshot } from '../../shared/types';
import {
  PlanChips,
  ProviderGlyph,
  ProviderRefreshBtn,
  QuotaRow,
  ServiceStatusMark,
  TrendBars,
} from './Primitives';

export function ProviderCard({
  state,
  id,
  isZh,
  onToggleExpand,
  onToggleMode,
  onToggleResetFormat,
  onPickHeadline,
  onRefresh,
  onOpenExternal,
  onContextMenu,
  draggable,
  onDragStart,
  onDragOver,
  onDrop,
  isDragging,
}: {
  state: AppStateSnapshot;
  id: ProviderID;
  isZh: boolean;
  onToggleExpand: () => void;
  onToggleMode: () => void;
  onToggleResetFormat: () => void;
  onPickHeadline: (windowId: string | null) => void;
  onRefresh: () => void;
  onOpenExternal: (url: string) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  draggable?: boolean;
  onDragStart?: () => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDrop?: () => void;
  isDragging?: boolean;
}) {
  const cfg = state.config;
  const meta = PROVIDER_MAP[id];
  const phase = state.phases[id];
  const snapshot: UsageSnapshot | undefined =
    phase && (phase.kind === 'loaded' || phase.kind === 'stale') ? phase.snapshot : undefined;
  const status = state.serviceStatus[id];
  const expanded = cfg.expandedCards.includes(id);
  const compact = cfg.panelDensity === 'compact';
  const loading = state.loadingProviders.includes(id);
  const name = isZh ? meta.nameZh : meta.nameEn;

  const chips: string[] = [];
  if (snapshot?.planName) chips.push(snapshot.planName);
  if (snapshot?.edition) chips.push(snapshot.edition);

  const primary = snapshot ? selectPrimaryWindows(snapshot, cfg.headlineWindows[id]) : [];
  const primaryIds = new Set(primary.map((w) => w.id));
  const represented = new Set(snapshot?.balance?.representedWindowIDs ?? []);
  const rest = snapshot
    ? snapshot.windows.filter((w) => !primaryIds.has(w.id) && !represented.has(w.id) && !w.credit)
    : [];
  const hasMore =
    Boolean(snapshot) &&
    (rest.length > 0 ||
      Boolean(snapshot?.resetCredits && snapshot.resetCredits.available >= 0) ||
      Boolean(meta.costSource) ||
      Boolean(meta.statusPageURL) ||
      Boolean(meta.dashboardURL));

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onContextMenu={onContextMenu}
      style={{
        background: 'rgba(255,255,255,0.05)',
        borderRadius: 12,
        padding: compact ? '6px 8px' : '10px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 5 : 9,
        opacity: isDragging ? 0.55 : 1,
        transform: isDragging ? 'scale(1.015)' : undefined,
        transition: 'transform 0.16s var(--ease-strong), opacity 0.15s ease',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <ProviderGlyph id={id} size={compact ? 13 : 16} onDark />
          <span
            style={{
              fontSize: compact ? 12 : 13,
              fontWeight: 600,
              color: '#fff',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {name}
          </span>
          {!compact && <PlanChips labels={chips} title={snapshot?.source} />}
          <div style={{ flex: 1 }} />
          {status && <ServiceStatusMark status={status} isZh={isZh} />}
          <ProviderRefreshBtn
            loading={loading}
            onClick={onRefresh}
            title={t(isZh, `Refresh ${name}`, `刷新 ${name}`)}
          />
        </div>

        {!compact && snapshot?.account && !cfg.privacyMasked && (
          <span
            className="mono"
            style={{
              fontSize: 10,
              color: 'rgba(255,255,255,0.40)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {snapshot.account}
            {snapshot.source ? ` · ${snapshot.source}` : ''}
          </span>
        )}
      </div>

      {/* Content by Phase */}
      {!phase || phase.kind === 'loading' ? (
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.52)', padding: '2px 0' }}>
          {t(isZh, 'Loading…', '加载中…')}
        </div>
      ) : phase.kind === 'failed' ? (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 11, color: PALETTE.amber, lineHeight: 1.4 }}>
          <AlertCircle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{phase.message}</span>
        </div>
      ) : phase.kind === 'notice' ? (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 11, color: 'rgba(255,255,255,0.6)', lineHeight: 1.4 }}>
          <Info size={13} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{phase.message}</span>
        </div>
      ) : snapshot ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 4 : 9 }}>
          {phase.kind === 'stale' && (
            <div
              style={{
                fontSize: 10.5,
                color: PALETTE.amber,
                background: 'rgba(245,165,36,0.10)',
                borderRadius: 6,
                padding: '4px 8px',
              }}
            >
              {t(isZh, `Showing cached reading · ${phase.error}`, `显示缓存读数 · ${phase.error}`)}
            </div>
          )}

          {/* Balance sheet (prepaid providers like DeepSeek / OpenRouter / SiliconFlow) */}
          {snapshot.balance && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                {snapshot.balance.balances.map((b) => (
                  <div key={b.currency} style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <span className="mono" style={{ fontSize: compact ? 15 : 20, fontWeight: 600, color: '#fff' }}>
                      {formatNativeAmount(b.total, b.currency)}
                    </span>
                    {!compact && b.granted ? (
                      <span style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.45)' }}>
                        {t(
                          isZh,
                          `${formatNativeAmount(b.paid ?? 0, b.currency)} paid + ${formatNativeAmount(b.granted, b.currency)} granted`,
                          `充值 ${formatNativeAmount(b.paid ?? 0, b.currency)} + 赠送 ${formatNativeAmount(b.granted, b.currency)}`
                        )}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
              {!compact && (snapshot.balance.todaySpend != null || snapshot.balance.last30Spend != null) && (
                <div style={{ display: 'flex', gap: 12, fontSize: 10.5, color: 'rgba(255,255,255,0.52)' }}>
                  {snapshot.balance.todaySpend != null && (
                    <span>
                      {t(isZh, 'Today', '今日')}{' '}
                      <strong className="mono" style={{ color: 'rgba(255,255,255,0.85)', fontWeight: 500 }}>
                        {formatNativeAmount(snapshot.balance.todaySpend, snapshot.balance.balances[0]?.currency || 'CNY')}
                      </strong>
                    </span>
                  )}
                  {snapshot.balance.last30Spend != null && (
                    <span>
                      {t(isZh, '30d', '30 天')}{' '}
                      <strong className="mono" style={{ color: 'rgba(255,255,255,0.85)', fontWeight: 500 }}>
                        {formatNativeAmount(snapshot.balance.last30Spend, snapshot.balance.balances[0]?.currency || 'CNY')}
                      </strong>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Primary quota rows */}
          {primary.map((win) => (
            <QuotaRow
              key={win.id}
              state={state}
              id={id}
              window={win}
              isZh={isZh}
              compact={compact}
              onToggleMode={onToggleMode}
              onToggleResetFormat={onToggleResetFormat}
              onPickHeadline={onPickHeadline}
            />
          ))}

          {/* Expand caret */}
          {hasMore && (
            <div style={{ display: 'flex', justifyContent: 'center', margin: '-2px 0' }}>
              <button
                onClick={onToggleExpand}
                title={expanded ? t(isZh, 'Show less', '收起') : t(isZh, 'Show more', '展开更多')}
                style={{
                  width: 44,
                  height: 15,
                  border: 'none',
                  background: 'transparent',
                  color: 'rgba(255,255,255,0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <ChevronDown
                  size={12}
                  style={{
                    transform: expanded ? 'rotate(180deg)' : undefined,
                    transition: 'transform 0.2s var(--ease-strong)',
                  }}
                />
              </button>
            </div>
          )}

          {/* Expanded details */}
          {expanded && (
            <div className="qb-detail-reveal" style={{ display: 'flex', flexDirection: 'column', gap: 9, paddingTop: 2 }}>
              {rest.map((win) => (
                <QuotaRow
                  key={win.id}
                  state={state}
                  id={id}
                  window={win}
                  isZh={isZh}
                  compact={compact}
                  onToggleMode={onToggleMode}
                  onToggleResetFormat={onToggleResetFormat}
                  onPickHeadline={onPickHeadline}
                />
              ))}

              {/* Early reset credits */}
              {snapshot.resetCredits && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                  <RotateCcw size={11} style={{ color: `#${meta.accentHex}` }} />
                  <span style={{ color: '#fff', fontWeight: 500 }}>{t(isZh, 'Early resets', '限额重置次数')}</span>
                  <div style={{ flex: 1 }} />
                  {snapshot.resetCredits.totalEarned && snapshot.resetCredits.totalEarned > snapshot.resetCredits.available ? (
                    <span className="tabular" style={{ color: 'rgba(255,255,255,0.45)' }}>
                      {t(isZh, `${snapshot.resetCredits.totalEarned} given ·`, `累计获得 ${snapshot.resetCredits.totalEarned} 次 ·`)}
                    </span>
                  ) : null}
                  <span
                    className="tabular"
                    style={{
                      fontWeight: 600,
                      color: snapshot.resetCredits.available > 0 ? `#${meta.accentHex}` : 'rgba(255,255,255,0.5)',
                    }}
                  >
                    {t(isZh, `${snapshot.resetCredits.available} available`, `${snapshot.resetCredits.available} 次可用`)}
                  </span>
                </div>
              )}

              {/* Local log trend + spend rows (Claude / Codex / OpenCode) */}
              {meta.costSource && (
                <>
                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
                    <span style={{ fontSize: 11, fontWeight: 500, color: '#fff' }}>
                      {t(isZh, 'Usage trend', '用量趋势')}
                    </span>
                    <TrendBars
                      days={state.cost.daily.slice(-30)}
                      accentHex={meta.accentHex}
                      currency={cfg.currency}
                      rates={state.currencyRates}
                      source={meta.costSource}
                      width={170}
                      height={22}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {(['today', 'yesterday', 'window'] as SpendPeriod[]).map((p) => {
                      const sp = state.cost.periods[p];
                      const usd = sp.bySource[meta.costSource!] ?? 0;
                      const tok =
                        cfg.tokenCounting === 'all'
                          ? sp.tokensBySource[meta.costSource!] ?? 0
                          : sp.billableBySource[meta.costSource!] ?? 0;
                      const lbl =
                        p === 'today'
                          ? t(isZh, 'Today', '今日')
                          : p === 'yesterday'
                            ? t(isZh, 'Yesterday', '昨日')
                            : t(isZh, `${state.cost.windowDays} days`, `${state.cost.windowDays} 天`);
                      return (
                        <div key={p} style={{ display: 'flex', alignItems: 'center', fontSize: 11 }}>
                          <span style={{ color: '#fff', fontWeight: 500 }}>{lbl}</span>
                          <div style={{ flex: 1 }} />
                          <span className="mono" style={{ color: usd > 0 || tok > 0 ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.4)' }}>
                            {usd > 0 || tok > 0
                              ? `${formatMoney(usd, cfg.currency, state.currencyRates)} · ${formatCompactTokens(tok)} tokens`
                              : t(isZh, 'No data', '暂无数据')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Footer links + updated age */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingTop: 2 }}>
                {meta.statusPageURL && (
                  <button
                    onClick={() => onOpenExternal(meta.statusPageURL!)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 10,
                      fontWeight: 500,
                      color: 'rgba(255,255,255,0.78)',
                      background: 'rgba(255,255,255,0.08)',
                      border: 'none',
                      borderRadius: 999,
                      padding: '4px 8px',
                      cursor: 'pointer',
                    }}
                  >
                    <Activity size={10} />
                    <span>{t(isZh, 'Status', '状态页')}</span>
                  </button>
                )}
                {meta.dashboardURL && (
                  <button
                    onClick={() => onOpenExternal(meta.dashboardURL)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 10,
                      fontWeight: 500,
                      color: 'rgba(255,255,255,0.78)',
                      background: 'rgba(255,255,255,0.08)',
                      border: 'none',
                      borderRadius: 999,
                      padding: '4px 8px',
                      cursor: 'pointer',
                    }}
                  >
                    <ArrowUpRight size={10} />
                    <span>{t(isZh, 'Console', '控制台')}</span>
                  </button>
                )}
                <div style={{ flex: 1 }} />
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)' }}>
                  {t(isZh, `Updated ${formatAge(snapshot.fetchedAt, isZh)}`, `更新于 ${formatAge(snapshot.fetchedAt, isZh)}`)}
                </span>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
