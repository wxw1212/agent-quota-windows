import React, { useState } from 'react';
import { ArrowUpRight, Copy, Plus, Trash2 } from 'lucide-react';
import { CURRENCIES, t } from '../../shared/format';
import type {
  AppLanguage,
  AppStateSnapshot,
  DeskCardSize,
  DeskCardStyle,
  DockEdge,
  IslandChartStyle,
  MenuBarIconMode,
  MenuBarStyle,
  MeterMode,
  MeterStyle,
  PanelDensity,
  Presentation,
  QuotaConfig,
  ResetNotifyMode,
  ResetTimeFormat,
  ThemePreference,
  TokenCounting,
  UrgencyStyle,
} from '../../shared/types';
import { MenuBarStylePreview } from '../components/Primitives';
import { deskSizeLabel, deskStyleLabel } from '../surfaces/DesktopWidget';
import { GlassSegmented, SettingRow, SettingsCard, SettingToggle } from './SettingsPrimitives';

const ICON_STYLES: Array<{ value: MenuBarStyle; en: string; zh: string }> = [
  { value: 'dual', en: 'Dual cells', zh: '双层分段' },
  { value: 'dualBar', en: 'Dual bars', zh: '双层横条' },
  { value: 'segments', en: 'Segments', zh: '分段' },
  { value: 'bar', en: 'Bar', zh: '横条' },
  { value: 'ring', en: 'Ring', zh: '圆环' },
  { value: 'columns', en: 'Columns', zh: '柱形' },
  { value: 'grid', en: 'Grid', zh: '九宫格' },
  { value: 'battery', en: 'Battery', zh: '电量' },
  { value: 'gauge', en: 'Gauge', zh: '仪表' },
  { value: 'ticks', en: 'Scale', zh: '刻度' },
  { value: 'percent', en: 'Percent', zh: '数字' },
];

export function AppearancePane({
  state,
  isZh,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const cfg = state.config;
  return (
    <>
      <SettingsCard title={t(isZh, 'System tray icon', '托盘图标')}>
        <SettingRow title={t(isZh, 'Display', '显示内容')}>
          <GlassSegmented<MenuBarIconMode>
            value={cfg.iconMode}
            onChange={(v) => void updateConfig({ iconMode: v })}
            options={[
              { value: 'meter', label: t(isZh, 'Reading', '用量图标') },
              { value: 'logo', label: t(isZh, 'Logo', '应用 Logo') },
              { value: 'hidden', label: t(isZh, 'Minimal', '极简') },
            ]}
          />
        </SettingRow>

        {cfg.iconMode === 'meter' && (
          <SettingRow title={t(isZh, 'Icon style', '图标样式')}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 7 }}>
              {ICON_STYLES.map((item) => {
                const active = cfg.iconStyle === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => void updateConfig({ iconStyle: item.value })}
                    style={{
                      border: active ? '1.5px solid var(--settings-accent)' : '1px solid var(--settings-edge)',
                      borderRadius: 8,
                      padding: '8px 6px',
                      background: active ? 'var(--settings-accent)' : 'var(--settings-field)',
                      color: active ? 'var(--settings-ink)' : 'var(--settings-text)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 5,
                      cursor: 'pointer',
                    }}
                  >
                    <MenuBarStylePreview style={item.value} />
                    <span style={{ fontSize: 10.5, fontWeight: active ? 600 : 400 }}>
                      {isZh ? item.zh : item.en}
                    </span>
                  </button>
                );
              })}
            </div>
          </SettingRow>
        )}

        <SettingRow title={t(isZh, 'Meter fills with', '读数方向')}>
          <GlassSegmented<MeterMode>
            maxWidth={260}
            value={cfg.meterMode}
            onChange={(v) => void updateConfig({ meterMode: v })}
            options={[
              { value: 'remaining', label: t(isZh, 'Remaining', '剩余') },
              { value: 'used', label: t(isZh, 'Used', '已用') },
            ]}
          />
        </SettingRow>
      </SettingsCard>

      <SettingsCard title={t(isZh, 'Bars and figures', '进度条与数字')}>
        <SettingRow title={t(isZh, 'Bar style', '进度条样式')}>
          <GlassSegmented<MeterStyle>
            maxWidth={260}
            value={cfg.meterStyle}
            onChange={(v) => void updateConfig({ meterStyle: v })}
            options={[
              { value: 'stepped', label: t(isZh, 'Stepped', '阶梯') },
              { value: 'continuous', label: t(isZh, 'Continuous', '连续') },
            ]}
          />
        </SettingRow>

        <SettingRow title={t(isZh, 'Warning colour', '告警变色')}>
          <GlassSegmented<UrgencyStyle>
            maxWidth={360}
            value={cfg.urgencyStyle}
            onChange={(v) => void updateConfig({ urgencyStyle: v })}
            options={[
              { value: 'bar', label: t(isZh, 'By usage', '按用量变色') },
              { value: 'figure', label: t(isZh, 'Figure only', '只让数字变色') },
              { value: 'pace', label: t(isZh, 'By pace', '按节奏变色') },
            ]}
          />
        </SettingRow>

        <SettingRow title={t(isZh, 'Reset time', '重置时间')}>
          <GlassSegmented<ResetTimeFormat>
            maxWidth={260}
            value={cfg.resetTimeFormat}
            onChange={(v) => void updateConfig({ resetTimeFormat: v })}
            options={[
              { value: 'countdown', label: t(isZh, 'Countdown', '倒计时') },
              { value: 'exact', label: t(isZh, 'Exact time', '具体时间') },
            ]}
          />
        </SettingRow>

        <SettingToggle
          title={t(isZh, 'Always show pace projection', '始终显示节奏刻度与预测')}
          checked={cfg.alwaysShowPace}
          onChange={(v) => void updateConfig({ alwaysShowPace: v })}
        />
      </SettingsCard>

      <SettingsCard title={t(isZh, 'Panel and theme', '面板与主题')}>
        <SettingRow title={t(isZh, 'Theme', '设置窗口主题')}>
          <GlassSegmented<ThemePreference>
            maxWidth={320}
            value={cfg.theme}
            onChange={(v) => void updateConfig({ theme: v })}
            options={[
              { value: 'system', label: t(isZh, 'System', '跟随系统') },
              { value: 'light', label: t(isZh, 'Light', '浅色') },
              { value: 'dark', label: t(isZh, 'Dark', '深色') },
            ]}
          />
        </SettingRow>

        <SettingRow title={t(isZh, 'Panel density', '面板密度')}>
          <GlassSegmented<PanelDensity>
            maxWidth={260}
            value={cfg.panelDensity}
            onChange={(v) => void updateConfig({ panelDensity: v })}
            options={[
              { value: 'regular', label: t(isZh, 'Regular', '标准') },
              { value: 'compact', label: t(isZh, 'Compact', '紧凑') },
            ]}
          />
        </SettingRow>

        <SettingRow title={t(isZh, 'Currency', '货币单位')}>
          <select
            className="qb-input"
            style={{ maxWidth: 220 }}
            value={cfg.currency}
            onChange={(e) => void updateConfig({ currency: e.target.value })}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code} style={{ color: '#000' }}>
                {c.code} ({c.symbol}) · {isZh ? c.nameZh : c.nameEn}
              </option>
            ))}
          </select>
        </SettingRow>

        <SettingRow title={t(isZh, 'Token counting', 'Token 统计范围')}>
          <GlassSegmented<TokenCounting>
            maxWidth={300}
            value={cfg.tokenCounting}
            onChange={(v) => void updateConfig({ tokenCounting: v })}
            options={[
              { value: 'all', label: t(isZh, 'All tokens', '全部 token') },
              { value: 'billable', label: t(isZh, 'Input + output', '仅输入和输出') },
            ]}
          />
        </SettingRow>

        <SettingToggle
          title={t(isZh, 'Show spend card at top of panel', '在面板顶部显示花费卡片')}
          checked={cfg.showSpendCard}
          onChange={(v) => void updateConfig({ showSpendCard: v })}
        />
        <SettingToggle
          title={t(isZh, 'Translucent panel background', '面板背景半透明')}
          checked={cfg.panelTranslucent}
          onChange={(v) => void updateConfig({ panelTranslucent: v })}
        />
        <SettingToggle
          title={t(isZh, 'Reduce animations', '减弱动画效果')}
          checked={cfg.reduceMotion}
          onChange={(v) => void updateConfig({ reduceMotion: v })}
        />
      </SettingsCard>
    </>
  );
}

export function PresentationPane({
  state,
  isZh,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const cfg = state.config;
  return (
    <>
      <SettingsCard title={t(isZh, 'Floating surface', '悬浮形态')}>
        <SettingRow title={t(isZh, 'Surface', '展示形态')}>
          <GlassSegmented<Presentation>
            maxWidth={360}
            value={cfg.presentation}
            onChange={(v) => void updateConfig({ presentation: v })}
            options={[
              { value: 'menuBar', label: t(isZh, 'Tray only', '仅托盘栏') },
              { value: 'island', label: t(isZh, 'Top island', '顶部灵动岛') },
              { value: 'edgeDock', label: t(isZh, 'Edge dock', '边缘停靠条') },
            ]}
          />
        </SettingRow>

        {state.displays.length > 1 && (
          <SettingRow title={t(isZh, 'Display', '显示屏幕')}>
            <select
              className="qb-input"
              style={{ maxWidth: 280 }}
              value={cfg.displayId ?? ''}
              onChange={(e) => void updateConfig({ displayId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="" style={{ color: '#000' }}>
                {t(isZh, 'Primary display', '主屏幕')}
              </option>
              {state.displays.map((d) => (
                <option key={d.id} value={d.id} style={{ color: '#000' }}>
                  {d.label} ({d.bounds.width}×{d.bounds.height})
                </option>
              ))}
            </select>
          </SettingRow>
        )}
      </SettingsCard>

      {cfg.presentation === 'island' && (
        <SettingsCard title={t(isZh, 'Top island options', '顶部灵动岛设置')}>
          <SettingRow title={t(isZh, 'Panel layout', '面板样式')}>
            <GlassSegmented<string>
              maxWidth={260}
              value={cfg.islandWidePanel ? 'wide' : 'classic'}
              onChange={(v) => void updateConfig({ islandWidePanel: v === 'wide' })}
              options={[
                { value: 'classic', label: t(isZh, 'Classic', '经典') },
                { value: 'wide', label: t(isZh, 'Minimal (800px)', '简洁（宽版）') },
              ]}
            />
          </SettingRow>
          <SettingRow title={t(isZh, 'Chart style', '图表样式')}>
            <GlassSegmented<IslandChartStyle>
              maxWidth={360}
              value={cfg.islandChart}
              onChange={(v) => void updateConfig({ islandChart: v })}
              options={[
                { value: 'stepped', label: t(isZh, 'Stepped', '阶梯') },
                { value: 'bar', label: t(isZh, 'Bar', '条形') },
                { value: 'ring', label: t(isZh, 'Ring', '圆环') },
                { value: 'numeric', label: t(isZh, 'Numeric', '数字') },
              ]}
            />
          </SettingRow>
          <SettingToggle
            title={t(isZh, 'Icons only at rest, expand numbers on hover', '只显示图标，悬停显示数字')}
            checked={cfg.islandIconsOnly}
            onChange={(v) => void updateConfig({ islandIconsOnly: v })}
          />
          <SettingToggle
            title={t(isZh, 'Open panel on hover', '鼠标悬停展开面板')}
            checked={cfg.islandOpensOnHover}
            onChange={(v) => void updateConfig({ islandOpensOnHover: v })}
          />
          <SettingToggle
            title={t(isZh, 'Ambient border glow', '轮廓流光效果')}
            checked={cfg.islandGlow}
            onChange={(v) => void updateConfig({ islandGlow: v })}
          />
          <SettingToggle
            title={t(isZh, 'Keep glow orbiting continuously', '光晕一直转')}
            disabled={!cfg.islandGlow || cfg.islandIconsOnly}
            checked={cfg.islandSweepAlways}
            onChange={(v) => void updateConfig({ islandSweepAlways: v })}
          />
        </SettingsCard>
      )}

      {cfg.presentation === 'edgeDock' && (
        <SettingsCard title={t(isZh, 'Edge dock options', '边缘停靠条设置')}>
          <SettingRow title={t(isZh, 'Screen edge', '停靠边缘')}>
            <GlassSegmented<DockEdge>
              maxWidth={240}
              value={cfg.dockEdge}
              onChange={(v) => void updateConfig({ dockEdge: v })}
              options={[
                { value: 'right', label: t(isZh, 'Right', '右侧') },
                { value: 'left', label: t(isZh, 'Left', '左侧') },
              ]}
            />
          </SettingRow>
          <SettingToggle
            title={t(isZh, 'Always keep strip expanded', '始终保持展开不收起')}
            checked={cfg.dockAlwaysVisible}
            onChange={(v) => void updateConfig({ dockAlwaysVisible: v })}
          />
        </SettingsCard>
      )}

      <SettingsCard title={t(isZh, 'Desktop cards', '桌面卡片')}>
        <SettingToggle
          title={t(isZh, 'Show desktop cards', '启用桌面卡片')}
          checked={cfg.widgetEnabled}
          onChange={(v) => void updateConfig({ widgetEnabled: v })}
        />
        <SettingToggle
          title={t(isZh, 'Keep cards above other windows', '卡片始终置顶显示')}
          disabled={!cfg.widgetEnabled}
          checked={cfg.widgetAlwaysOnTop}
          onChange={(v) => void updateConfig({ widgetAlwaysOnTop: v })}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          {cfg.deskCards.map((card, i) => (
            <div
              key={card.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--settings-surface)',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, minWidth: 56 }}>
                {t(isZh, `Card ${i + 1}`, `卡片 ${i + 1}`)}
              </span>
              <select
                className="qb-input"
                style={{ width: 130 }}
                value={card.style}
                onChange={(e) => void window.quotabar?.updateDeskCard(card.id, { style: e.target.value as DeskCardStyle })}
              >
                {(['focus', 'gauge', 'trend', 'daily', 'grid', 'ranking', 'classic'] as DeskCardStyle[]).map((st) => (
                  <option key={st} value={st} style={{ color: '#000' }}>
                    {deskStyleLabel(st, isZh)}
                  </option>
                ))}
              </select>
              <select
                className="qb-input"
                style={{ width: 88 }}
                value={card.size}
                onChange={(e) => void window.quotabar?.updateDeskCard(card.id, { size: e.target.value as DeskCardSize })}
              >
                {(['small', 'medium', 'large'] as DeskCardSize[]).map((sz) => (
                  <option key={sz} value={sz} style={{ color: '#000' }}>
                    {deskSizeLabel(sz, isZh)}
                  </option>
                ))}
              </select>
              <div style={{ flex: 1 }} />
              <button
                className="qb-glass-btn destructive"
                style={{ minWidth: 32, padding: '0 8px' }}
                onClick={() => void window.quotabar?.removeDeskCard(card.id)}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}

          <div>
            <button className="qb-glass-btn" onClick={() => void window.quotabar?.addDeskCard()}>
              <Plus size={12} />
              <span>{t(isZh, 'Add a desktop card', '添加一张桌面卡片')}</span>
            </button>
          </div>
        </div>
      </SettingsCard>
    </>
  );
}

export function AlertsPane({
  state,
  isZh,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const alerts = state.config.alerts;
  const patchAlerts = (p: Partial<typeof alerts>) => void updateConfig({ alerts: { ...alerts, ...p } });

  return (
    <>
      <SettingsCard title={t(isZh, 'Thresholds', '阈值线')}>
        <SettingToggle
          title={t(isZh, 'Windows desktop notifications', '开启 Windows 系统通知')}
          caption={t(
            isZh,
            'Even with notifications off, figures and bars still turn amber and red at these lines.',
            '关闭通知后，面板和卡片的数字仍会按这两条阈值线变琥珀色和红色。'
          )}
          checked={alerts.notificationsEnabled}
          onChange={(v) => patchAlerts({ notificationsEnabled: v })}
        />

        <SettingRow title={t(isZh, 'Warning line', '警告线（琥珀色）')}>
          <GlassSegmented<number>
            maxWidth={340}
            value={alerts.warningThreshold}
            onChange={(v) => patchAlerts({ warningThreshold: v, criticalThreshold: Math.max(alerts.criticalThreshold, v + 5) })}
            options={[
              { value: 60, label: '60%' },
              { value: 70, label: '70%' },
              { value: 80, label: '80%' },
              { value: 85, label: '85%' },
            ]}
          />
        </SettingRow>

        <SettingRow title={t(isZh, 'Critical line', '严重线（红色）')}>
          <GlassSegmented<number>
            maxWidth={340}
            value={alerts.criticalThreshold}
            onChange={(v) => patchAlerts({ criticalThreshold: v })}
            options={[
              { value: 85, label: '85%' },
              { value: 90, label: '90%' },
              { value: 95, label: '95%' },
              { value: 98, label: '98%' },
            ]}
          />
        </SettingRow>
      </SettingsCard>

      <SettingsCard title={t(isZh, 'Pace and resets', '节奏与重置提醒')}>
        <SettingToggle
          title={t(isZh, 'Almost out (<10% left)', '快用完提醒（剩余不足 10%）')}
          checked={alerts.almostOut}
          onChange={(v) => patchAlerts({ almostOut: v })}
        />
        <SettingToggle
          title={t(isZh, 'Cutting it close', '余量很紧提醒')}
          checked={alerts.cuttingClose}
          onChange={(v) => patchAlerts({ cuttingClose: v })}
        />
        <SettingToggle
          title={t(isZh, 'Projected to run out before reset', '预计重置前用完提醒')}
          checked={alerts.willRunOut}
          onChange={(v) => patchAlerts({ willRunOut: v })}
        />
        <SettingToggle
          title={t(isZh, 'Reset celebration effects', '额度重置动效高亮')}
          checked={alerts.resetEffects}
          onChange={(v) => patchAlerts({ resetEffects: v })}
        />
        <SettingRow title={t(isZh, 'Reset notification', '重置通知')}>
          <GlassSegmented<ResetNotifyMode>
            maxWidth={340}
            value={alerts.resetNotify}
            onChange={(v) => patchAlerts({ resetNotify: v })}
            options={[
              { value: 'off', label: t(isZh, 'Off', '关闭') },
              { value: 'afterHeavyUse', label: t(isZh, 'After 90%+ use', '用超 90% 时') },
              { value: 'always', label: t(isZh, 'Always', '每次重置') },
            ]}
          />
        </SettingRow>
      </SettingsCard>
    </>
  );
}

export function GeneralPane({
  state,
  isZh,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const cfg = state.config;
  const [proxyUrl, setProxyUrl] = useState(cfg.proxy.url);
  const [hotkeyText, setHotkeyText] = useState(cfg.hotkey);
  const [copiedCurl, setCopiedCurl] = useState(false);

  return (
    <>
      <SettingsCard title={t(isZh, 'General', '基础设置')}>
        <SettingRow title={t(isZh, 'Language', '界面语言')}>
          <GlassSegmented<AppLanguage>
            maxWidth={320}
            value={cfg.language}
            onChange={(v) => void updateConfig({ language: v })}
            options={[
              { value: 'system', label: t(isZh, 'System', '跟随系统') },
              { value: 'zh', label: '简体中文' },
              { value: 'en', label: 'English' },
            ]}
          />
        </SettingRow>

        <SettingRow title={t(isZh, 'Data source', '数据来源')}>
          <GlassSegmented<string>
            maxWidth={320}
            value={cfg.demoMode ? 'demo' : 'live'}
            onChange={(v) => void updateConfig({ demoMode: v === 'demo' })}
            options={[
              { value: 'live', label: t(isZh, 'Live Local', '实时读取本机') },
              { value: 'demo', label: t(isZh, 'Preview Data', '演示数据') },
            ]}
          />
        </SettingRow>

        <SettingRow title={t(isZh, 'Refresh cadence', '自动刷新频率')}>
          <GlassSegmented<number>
            maxWidth={300}
            value={cfg.refreshMinutes}
            onChange={(v) => void updateConfig({ refreshMinutes: v })}
            options={[
              { value: 5, label: t(isZh, '5 min', '5 分钟') },
              { value: 15, label: t(isZh, '15 min', '15 分钟') },
              { value: 30, label: t(isZh, '30 min', '30 分钟') },
            ]}
          />
        </SettingRow>

        <SettingToggle
          title={t(isZh, 'Launch QuotaBar at Windows login', '开机自动启动 QuotaBar')}
          checked={cfg.launchAtLogin}
          onChange={(v) => void updateConfig({ launchAtLogin: v })}
        />

        <SettingToggle
          title={t(isZh, 'Privacy mode (hide account emails)', '隐私模式（隐藏账号邮箱）')}
          checked={cfg.privacyMasked}
          onChange={(v) => void updateConfig({ privacyMasked: v })}
        />
      </SettingsCard>

      <SettingsCard title={t(isZh, 'Global shortcut', '全局快捷键')}>
        <SettingRow title={t(isZh, 'Toggle panel', '呼出面板')}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="qb-input mono"
              style={{ maxWidth: 240 }}
              value={hotkeyText}
              onChange={(e) => setHotkeyText(e.target.value)}
              placeholder="CommandOrControl+Alt+Q"
            />
            <button
              className="qb-glass-btn"
              onClick={() => void updateConfig({ hotkey: hotkeyText.trim() })}
            >
              {t(isZh, 'Apply', '应用')}
            </button>
          </div>
        </SettingRow>
      </SettingsCard>

      <SettingsCard title={t(isZh, 'Local HTTP API', '本地 JSON 接口')}>
        <SettingToggle
          title={t(isZh, 'Serve JSON on 127.0.0.1:6736', '在 127.0.0.1:6736 提供本地接口')}
          caption={t(
            isZh,
            'Loopback only, no CORS, never exposes credentials or account names.',
            '仅本机回环可访问，不含任何凭据或账号名，供其他本地工具读取。'
          )}
          checked={cfg.localAPIEnabled}
          onChange={(v) => void updateConfig({ localAPIEnabled: v })}
        />
        {cfg.localAPIEnabled && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 8,
              background: 'var(--settings-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <code className="mono" style={{ fontSize: 11, color: 'var(--settings-text)' }}>
              curl http://127.0.0.1:{cfg.localAPIPort}/v1/limits
            </code>
            <button
              className="qb-glass-btn"
              style={{ height: 24, minWidth: 0, padding: '0 8px', fontSize: 11 }}
              onClick={() => {
                navigator.clipboard?.writeText(`curl http://127.0.0.1:${cfg.localAPIPort}/v1/limits`).catch(() => {});
                setCopiedCurl(true);
                setTimeout(() => setCopiedCurl(false), 1500);
              }}
            >
              <Copy size={11} />
              {copiedCurl ? t(isZh, 'Copied', '已复制') : t(isZh, 'Copy', '复制')}
            </button>
          </div>
        )}
      </SettingsCard>

      <SettingsCard title={t(isZh, 'Network proxy', '网络代理')}>
        <SettingRow title={t(isZh, 'Proxy mode', '代理模式')}>
          <GlassSegmented<'system' | 'custom' | 'none'>
            maxWidth={320}
            value={cfg.proxy.mode}
            onChange={(m) => void updateConfig({ proxy: { ...cfg.proxy, mode: m } })}
            options={[
              { value: 'system', label: t(isZh, 'Windows System', '跟随系统') },
              { value: 'custom', label: t(isZh, 'Custom', '自定义') },
              { value: 'none', label: t(isZh, 'Direct', '直连') },
            ]}
          />
        </SettingRow>
        {cfg.proxy.mode === 'custom' && (
          <SettingRow title={t(isZh, 'Proxy URL', '代理地址')}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="qb-input mono"
                placeholder="http://127.0.0.1:7897 or socks5://127.0.0.1:7897"
                value={proxyUrl}
                onChange={(e) => setProxyUrl(e.target.value)}
              />
              <button
                className="qb-glass-btn prominent"
                onClick={() => void updateConfig({ proxy: { mode: 'custom', url: proxyUrl.trim() } })}
              >
                {t(isZh, 'Save', '保存')}
              </button>
            </div>
          </SettingRow>
        )}
      </SettingsCard>
    </>
  );
}

export function AboutPane({ state, isZh }: { state: AppStateSnapshot; isZh: boolean }) {
  return (
    <SettingsCard>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <img src="./icon.png" alt="QuotaBar" style={{ width: 52, height: 52, borderRadius: 12 }} />
        <div>
          <div className="wordmark" style={{ fontSize: 20, color: 'var(--settings-text)' }}>
            QuotaBar for Windows
          </div>
          <div className="mono" style={{ fontSize: 12, color: 'var(--settings-text-secondary)' }}>
            v{state.version} · MIT License
          </div>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6, color: 'var(--settings-text-secondary)' }}>
        {t(
          isZh,
          'Every AI coding quota at a glance — in your Windows system tray, top island, screen edge dock, or desktop cards. All readings and local session logs are processed on your PC with zero telemetry. Manually entered keys are encrypted using Windows DPAPI.',
          '每个 AI 编码额度，抬眼就看见——在 Windows 托盘栏、顶部灵动岛、屏幕边缘停靠条或桌面上。所有服务商读取与会话日志统计均在本地电脑完成，无任何遥测上报；手动填写的密钥通过 Windows DPAPI 加密保存。'
        )}
      </p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          className="qb-glass-btn"
          onClick={() => void window.quotabar?.openExternal('https://github.com/QuotaBar/QuotaBar')}
        >
          <span>GitHub (QuotaBar)</span>
          <ArrowUpRight size={12} />
        </button>
        <button
          className="qb-glass-btn"
          onClick={() => void window.quotabar?.openExternal('https://quota.bar/zh/')}
        >
          <span>quota.bar</span>
          <ArrowUpRight size={12} />
        </button>
      </div>
    </SettingsCard>
  );
}
