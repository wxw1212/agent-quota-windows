import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Ellipsis,
  EyeOff,
  Power,
  RefreshCw,
  Settings,
  Share2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { PROVIDER_MAP } from '../../shared/providers';
import { formatAge, t } from '../../shared/format';
import { PALETTE } from '../../shared/usageRamp';
import type { AppStateSnapshot, ProviderID, QuotaConfig } from '../../shared/types';
import { ProviderGlyph } from '../components/Primitives';
import { SpendCard } from '../components/SpendCard';
import { ProviderCard } from '../components/ProviderCard';

export function MenuPanel({
  state,
  isZh,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const cfg = state.config;
  const contentRef = useRef<HTMLDivElement>(null);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [dragId, setDragId] = useState<ProviderID | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ id: ProviderID; x: number; y: number } | null>(null);

  const flashNotice = (msg: string) => {
    setCopiedNotice(msg);
    setTimeout(() => setCopiedNotice(null), 2000);
  };

  // Report natural height so Electron sizes the tray popover snugly
  useEffect(() => {
    if (!contentRef.current || !window.quotabar) return;
    const ro = new ResizeObserver(() => {
      const h = contentRef.current?.scrollHeight ?? 480;
      void window.quotabar.resizeMenuPanel(h + 44);
    });
    ro.observe(contentRef.current);
    return () => ro.disconnect();
  }, [cfg.enabled.length, cfg.expandedCards.length, cfg.panelDensity, cfg.showSpendCard, cfg.welcomeDismissed]);

  // Keyboard shortcuts: Esc close, Ctrl+R refresh all, Ctrl+, open settings
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (optionsOpen || ctxMenu) {
          setOptionsOpen(false);
          setCtxMenu(null);
        } else {
          void window.quotabar?.closeMenuPanel();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        void window.quotabar?.refreshAll();
      } else if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        void window.quotabar?.openSettings();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [optionsOpen, ctxMenu]);

  const hiddenOnPanel = new Set(cfg.hiddenProviders.panel ?? []);
  const visibleProviders = cfg.enabled.filter((id) => !hiddenOnPanel.has(id));
  const hiddenList = cfg.enabled.filter((id) => hiddenOnPanel.has(id));

  const failingCount = cfg.enabled.filter((id) => {
    const p = state.phases[id];
    return p?.kind === 'failed' || p?.kind === 'stale';
  }).length;

  const refreshLine = () => {
    if (state.isForceRefreshing) return t(isZh, 'Refreshing…', '正在刷新…');
    if (state.lastRefreshAt && Date.now() - Date.parse(state.lastRefreshAt) < 60_000) {
      return t(isZh, 'Updated just now', '刚刚更新');
    }
    const sec = Math.max(0, (Date.parse(state.nextRefreshAt) - Date.now()) / 1000);
    const mins = Math.ceil(sec / 60);
    return mins <= 1
      ? t(isZh, 'Auto-refresh within a minute', '1 分钟内自动刷新')
      : t(isZh, `Auto-refresh in ${mins}m`, `${mins} 分钟后自动刷新`);
  };

  const handleDropOn = (targetId: ProviderID) => {
    if (!dragId || dragId === targetId) return;
    const list = [...cfg.enabled];
    const from = list.indexOf(dragId);
    const to = list.indexOf(targetId);
    if (from < 0 || to < 0) return;
    list.splice(from, 1);
    list.splice(to, 0, dragId);
    setDragId(null);
    void updateConfig({ enabled: list });
  };

  const moveProvider = (id: ProviderID, delta: number) => {
    const list = [...cfg.enabled];
    const i = list.indexOf(id);
    const ni = i + delta;
    if (i < 0 || ni < 0 || ni >= list.length) return;
    [list[i], list[ni]] = [list[ni], list[i]];
    void updateConfig({ enabled: list });
  };

  return (
    <div
      onClick={() => {
        if (optionsOpen) setOptionsOpen(false);
        if (ctxMenu) setCtxMenu(null);
      }}
      className={cfg.reduceMotion ? 'reduce-motion' : undefined}
      style={{
        width: 372,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 14,
        background: cfg.panelTranslucent ? 'rgba(12, 12, 14, 0.84)' : '#000000',
        backdropFilter: cfg.panelTranslucent ? 'blur(24px) saturate(160%)' : undefined,
        border: '0.5px solid rgba(255,255,255,0.11)',
        overflow: 'hidden',
        position: 'relative',
        color: '#fff',
      }}
    >
      {/* Scrollable cards area */}
      <div className="scroll-hidden" style={{ flex: 1 }}>
        <div
          ref={contentRef}
          style={{
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: cfg.panelDensity === 'compact' ? 4 : 8,
          }}
        >
          {/* Welcome card */}
          {!cfg.welcomeDismissed && (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: 12,
                borderRadius: 12,
                background: 'rgba(255,255,255,0.07)',
              }}
            >
              <SlidersHorizontal size={15} style={{ color: 'rgba(255,255,255,0.7)', flexShrink: 0, marginTop: 2 }} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>
                  {t(isZh, 'Welcome to QuotaBar for Windows', '欢迎使用 QuotaBar Windows 版')}
                </span>
                <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', lineHeight: 1.4 }}>
                  {cfg.demoMode
                    ? t(
                        isZh,
                        'Currently showing preview data. Switch to Live mode or configure providers in Settings.',
                        '当前正在展示演示数据，随时可在设置中切换为实时读取本机登录或添加密钥。'
                      )
                    : t(
                        isZh,
                        `Tracking ${cfg.enabled.length} providers. Add or hide providers any time in Settings.`,
                        `已开启 ${cfg.enabled.length} 个服务商，随时可以在设置里增减。`
                      )}
                </span>
                <div style={{ paddingTop: 2, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {cfg.demoMode && (
                    <button
                      onClick={() => void updateConfig({ demoMode: false })}
                      style={{
                        border: 'none',
                        borderRadius: 999,
                        padding: '4px 10px',
                        fontSize: 11,
                        fontWeight: 600,
                        color: '#000',
                        background: PALETTE.live,
                        cursor: 'pointer',
                      }}
                    >
                      {t(isZh, 'Switch to Live Local', '切换为实时读取')}
                    </button>
                  )}
                  <button
                    onClick={() => void window.quotabar?.openSettings('providers')}
                    style={{
                      border: 'none',
                      borderRadius: 999,
                      padding: '4px 10px',
                      fontSize: 11,
                      fontWeight: 500,
                      color: '#fff',
                      background: 'rgba(255,255,255,0.12)',
                      cursor: 'pointer',
                    }}
                  >
                    {t(isZh, 'Open Settings', '打开设置')}
                  </button>
                </div>
              </div>
              <button
                className="qb-icon-btn"
                title={t(isZh, 'Dismiss', '关闭')}
                onClick={() => void updateConfig({ welcomeDismissed: true })}
              >
                <X size={12} />
              </button>
            </div>
          )}

          {/* Spend card */}
          {cfg.showSpendCard && (
            <SpendCard
              state={state}
              isZh={isZh}
              onSetMetric={(m) => void updateConfig({ spendMetric: m })}
              onShare={() => void window.quotabar?.openShareStudio()}
              onCopyNotice={flashNotice}
            />
          )}

          {/* Empty state */}
          {cfg.enabled.length === 0 && (
            <div
              style={{
                minHeight: 120,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 500, color: 'rgba(255,255,255,0.7)' }}>
                {t(isZh, 'No providers are on.', '还没有开启服务商。')}
              </span>
              <button
                onClick={() => void window.quotabar?.openSettings('providers')}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '5px 12px',
                  fontSize: 11,
                  fontWeight: 600,
                  background: '#fff',
                  color: '#000',
                  cursor: 'pointer',
                }}
              >
                {t(isZh, 'Choose providers', '选择服务商')}
              </button>
            </div>
          )}

          {/* Provider cards */}
          {visibleProviders.map((id) => (
            <ProviderCard
              key={id}
              state={state}
              id={id}
              isZh={isZh}
              draggable
              isDragging={dragId === id}
              onDragStart={() => setDragId(id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDropOn(id)}
              onToggleExpand={() => {
                const set = new Set(cfg.expandedCards);
                if (set.has(id)) set.delete(id);
                else set.add(id);
                void updateConfig({ expandedCards: Array.from(set) });
              }}
              onToggleMode={() => void updateConfig({ meterMode: cfg.meterMode === 'remaining' ? 'used' : 'remaining' })}
              onToggleResetFormat={() =>
                void updateConfig({ resetTimeFormat: cfg.resetTimeFormat === 'countdown' ? 'exact' : 'countdown' })
              }
              onPickHeadline={(windowId) => {
                const next = { ...cfg.headlineWindows };
                if (windowId) next[id] = windowId;
                else delete next[id];
                void updateConfig({ headlineWindows: next, selected: id });
              }}
              onRefresh={() => void window.quotabar?.refreshProvider(id)}
              onOpenExternal={(url) => void window.quotabar?.openExternal(url)}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtxMenu({ id, x: Math.min(e.clientX, 200), y: Math.min(e.clientY, 420) });
              }}
            />
          ))}

          {/* Hidden providers note */}
          {hiddenList.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 6px',
                fontSize: 11,
                color: 'rgba(255,255,255,0.5)',
              }}
            >
              <EyeOff size={11} />
              <span>{t(isZh, `${hiddenList.length} hidden here`, `${hiddenList.length} 个已在面板隐藏`)}</span>
              <div style={{ display: 'flex', marginLeft: 2 }}>
                {hiddenList.slice(0, 6).map((hid) => (
                  <span
                    key={hid}
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: '50%',
                      background: 'rgba(255,255,255,0.08)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginLeft: -3,
                    }}
                  >
                    <ProviderGlyph id={hid} size={10} onDark />
                  </span>
                ))}
              </div>
              <div style={{ flex: 1 }} />
              <button
                onClick={() => void updateConfig({ hiddenProviders: { ...cfg.hiddenProviders, panel: [] } })}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'rgba(255,255,255,0.7)',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {t(isZh, 'Show all', '全部显示')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Transient copied pill */}
      {copiedNotice && (
        <div
          style={{
            position: 'absolute',
            bottom: 52,
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#202024',
            border: '1px solid rgba(255,255,255,0.14)',
            borderRadius: 999,
            padding: '5px 12px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 11,
            fontWeight: 500,
            color: '#fff',
            boxShadow: '0 8px 20px rgba(0,0,0,0.55)',
            zIndex: 50,
          }}
        >
          <CheckCircle2 size={12} style={{ color: PALETTE.live }} />
          <span>{copiedNotice}</span>
        </div>
      )}

      {/* Context menu for provider card */}
      {ctxMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: ctxMenu.y,
            left: ctxMenu.x,
            width: 168,
            background: '#1a1a1d',
            border: '1px solid rgba(255,255,255,0.13)',
            borderRadius: 9,
            padding: 4,
            zIndex: 60,
            boxShadow: '0 12px 28px rgba(0,0,0,0.75)',
          }}
        >
          {[
            {
              label: t(isZh, 'Refresh', '刷新'),
              onClick: () => void window.quotabar?.refreshProvider(ctxMenu.id),
            },
            {
              label: t(isZh, 'Pin to tray icon', '钉到托盘图标'),
              onClick: () => void updateConfig({ selected: ctxMenu.id }),
            },
            {
              label: t(isZh, 'Move Up', '上移'),
              onClick: () => moveProvider(ctxMenu.id, -1),
            },
            {
              label: t(isZh, 'Move Down', '下移'),
              onClick: () => moveProvider(ctxMenu.id, 1),
            },
            {
              label: t(isZh, 'Hide on panel', '在面板中隐藏'),
              onClick: () =>
                void updateConfig({
                  hiddenProviders: {
                    ...cfg.hiddenProviders,
                    panel: [...(cfg.hiddenProviders.panel ?? []), ctxMenu.id],
                  },
                }),
            },
            {
              label: t(isZh, 'Turn off', '停用'),
              danger: true,
              onClick: () => void updateConfig({ enabled: cfg.enabled.filter((x) => x !== ctxMenu.id) }),
            },
          ].map((item) => (
            <button
              key={item.label}
              onClick={() => {
                item.onClick();
                setCtxMenu(null);
              }}
              style={{
                width: '100%',
                padding: '6px 9px',
                border: 'none',
                borderRadius: 6,
                background: 'transparent',
                color: item.danger ? PALETTE.red : 'rgba(255,255,255,0.88)',
                fontSize: 11.5,
                textAlign: 'left',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.09)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Footer (exact match to PanelFooter in MenuPanel.swift) */}
      <div
        style={{
          borderTop: '0.5px solid rgba(255,255,255,0.08)',
          background: 'rgba(15, 15, 16, 0.96)',
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          position: 'relative',
          flexShrink: 0,
        }}
      >
        <span
          className="qb-breathe"
          style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: failingCount === 0 ? PALETTE.live : PALETTE.amber,
            flexShrink: 0,
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            minWidth: 0,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
          }}
        >
          <span className="wordmark" style={{ fontSize: 11, color: 'rgba(255,255,255,0.72)' }}>
            QuotaBar {state.version}
          </span>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)' }}>·</span>
          <span
            className="tabular"
            title={
              state.lastRefreshAt
                ? t(isZh, `Last updated ${formatAge(state.lastRefreshAt, isZh)}`, `上次更新 ${formatAge(state.lastRefreshAt, isZh)}`)
                : ''
            }
            style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {refreshLine()}
          </span>
        </div>

        <div style={{ flex: 1 }} />

        <button
          className="qb-icon-btn"
          title={t(isZh, 'Refresh everything (Ctrl+R)', '全部刷新（Ctrl+R）')}
          onClick={() => void window.quotabar?.refreshAll()}
        >
          <RefreshCw size={12} className={state.isForceRefreshing ? 'qb-spin' : undefined} />
        </button>

        <button
          className="qb-icon-btn"
          title={t(isZh, 'Settings (Ctrl+,)', '设置（Ctrl+,）')}
          onClick={() => void window.quotabar?.openSettings()}
        >
          <Settings size={12} />
        </button>

        <div style={{ position: 'relative' }}>
          <button
            className="qb-icon-btn"
            title={t(isZh, 'Options', '选项')}
            onClick={(e) => {
              e.stopPropagation();
              setOptionsOpen((o) => !o);
            }}
          >
            <Ellipsis size={13} />
          </button>

          {optionsOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                bottom: 28,
                right: 0,
                width: 184,
                background: '#19191c',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 10,
                padding: 5,
                zIndex: 60,
                boxShadow: '0 12px 32px rgba(0,0,0,0.75)',
              }}
            >
              {[
                {
                  icon: <Settings size={12} />,
                  label: t(isZh, 'Settings…', '设置…'),
                  onClick: () => void window.quotabar?.openSettings(),
                },
                {
                  icon: <Share2 size={12} />,
                  label: t(isZh, 'Share Usage Card…', '分享用量卡片…'),
                  onClick: () => void window.quotabar?.openShareStudio(),
                },
                {
                  icon: <RefreshCw size={12} />,
                  label: t(isZh, 'Refresh Everything', '全部刷新'),
                  onClick: () => void window.quotabar?.refreshAll(),
                },
                {
                  icon: <Power size={12} />,
                  label: t(isZh, 'Quit QuotaBar', '退出 QuotaBar'),
                  danger: true,
                  onClick: () => void window.quotabar?.quitApp(),
                },
              ].map((item) => (
                <button
                  key={item.label}
                  onClick={() => {
                    item.onClick();
                    setOptionsOpen(false);
                  }}
                  style={{
                    width: '100%',
                    padding: '6px 9px',
                    border: 'none',
                    borderRadius: 6,
                    background: 'transparent',
                    color: item.danger ? PALETTE.red : 'rgba(255,255,255,0.88)',
                    fontSize: 11.5,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.09)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
