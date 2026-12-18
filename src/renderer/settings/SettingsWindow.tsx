import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Info,
  LayoutGrid,
  Minus,
  Monitor,
  Paintbrush,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { t } from '../../shared/format';
import type { SettingsSection } from '../../shared/ipc';
import type { AppStateSnapshot, ProviderID, QuotaConfig } from '../../shared/types';
import { ProvidersPane } from './ProvidersPane';
import { StatusPane, UsagePane } from './UsageAndStatusPanes';
import { AboutPane, AlertsPane, AppearancePane, GeneralPane, PresentationPane } from './ConfigPanes';

interface SectionDef {
  id: SettingsSection;
  en: string;
  zh: string;
  subEn: string;
  subZh: string;
  icon: React.ReactNode;
}

const SECTIONS: SectionDef[] = [
  {
    id: 'providers',
    en: 'Providers',
    zh: '服务商',
    subEn: 'Which services to track, and how each one signs in.',
    subZh: '要跟踪哪些服务，以及每个服务如何登录。',
    icon: <LayoutGrid size={14} />,
  },
  {
    id: 'usage',
    en: 'Usage',
    zh: '用量统计',
    subEn: 'Tokens from local CLI session logs: a year grid and the figures behind it.',
    subZh: '本机 CLI 会话日志里的 token 用量：全年热力图，以及各周期的数据量。',
    icon: <BarChart3 size={14} />,
  },
  {
    id: 'status',
    en: 'Service status',
    zh: '服务状态',
    subEn: "What each provider's public status page says right now.",
    subZh: '各服务商公开状态页此刻的读数，以及近 30 天可用性记录。',
    icon: <Activity size={14} />,
  },
  {
    id: 'appearance',
    en: 'Appearance',
    zh: '外观',
    subEn: 'What the tray glyph looks like and what it counts.',
    subZh: '托盘图标长什么样、进度条和数字如何展示。',
    icon: <Paintbrush size={14} />,
  },
  {
    id: 'presentation',
    en: 'Presentation',
    zh: '展示方式',
    subEn: 'Where the numbers live besides the system tray.',
    subZh: '除了托盘栏，数字还显示在顶部灵动岛、边缘停靠条或桌面卡片上。',
    icon: <Monitor size={14} />,
  },
  {
    id: 'alerts',
    en: 'Alerts',
    zh: '提醒',
    subEn: 'When to be told a limit is getting close.',
    subZh: '什么时候提醒你额度快用完了。',
    icon: <Bell size={14} />,
  },
  {
    id: 'general',
    en: 'General',
    zh: '通用',
    subEn: 'Language, refresh cadence, local API and network proxy.',
    subZh: '语言、刷新频率、本地接口与网络代理。',
    icon: <Settings size={14} />,
  },
  {
    id: 'about',
    en: 'About',
    zh: '关于',
    subEn: 'Version, and what this app does with your data.',
    subZh: '版本信息，以及这个应用如何处理你的数据。',
    icon: <Info size={14} />,
  },
];

export function SettingsWindow({
  state,
  isZh,
  isDark,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  isDark: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const [section, setSection] = useState<SettingsSection>('providers');
  const [initialProvider, setInitialProvider] = useState<ProviderID | undefined>(undefined);

  useEffect(() => {
    if (!window.quotabar) return;
    return window.quotabar.onSettingsNavigate(({ section: sec, provider }) => {
      if (sec) setSection(sec);
      if (provider) {
        setSection('providers');
        setInitialProvider(provider);
      }
    });
  }, []);

  const activeIndex = Math.max(0, SECTIONS.findIndex((s) => s.id === section));
  const current = SECTIONS[activeIndex] ?? SECTIONS[0];

  return (
    <div
      className={`${isDark ? 'theme-dark' : ''} ${state.config.reduceMotion ? 'reduce-motion' : ''}`}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        background: 'var(--settings-bg)',
        color: 'var(--settings-text)',
        overflow: 'hidden',
      }}
    >
      {/* Signature 180px pure-black left sidebar with traveling white SidebarRail */}
      <aside
        style={{
          width: 180,
          flexShrink: 0,
          background: '#000000',
          color: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          padding: '18px 8px 12px',
          position: 'relative',
        }}
      >
        {/* Drag titlebar area + Identity */}
        <div
          className="app-drag"
          data-tauri-drag-region
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '4px 12px 18px',
          }}
        >
          <img
            src="./icon.png"
            alt="QuotaBar"
            style={{ width: 28, height: 28, borderRadius: 6 }}
          />
          <span className="wordmark" style={{ fontSize: 16, color: '#fff' }}>
            QuotaBar
          </span>
        </div>

        {/* Navigation list with traveling glowing white rail */}
        <nav style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
          {/* Faint background rail */}
          <div
            style={{
              position: 'absolute',
              left: 4,
              top: 4,
              bottom: 4,
              width: 2,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.08)',
            }}
          />
          {/* Traveling glowing white segment */}
          <div
            style={{
              position: 'absolute',
              left: 4,
              top: activeIndex * 36 + 7,
              width: 2.5,
              height: 22,
              borderRadius: 999,
              background: '#ffffff',
              boxShadow: '0 0 12px 2px rgba(255,255,255,0.55)',
              transition: 'top 0.3s var(--ease-spring)',
            }}
          />

          {SECTIONS.map((item) => {
            const active = item.id === section;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                style={{
                  height: 36,
                  border: 'none',
                  background: 'transparent',
                  color: active ? '#ffffff' : 'rgba(255,255,255,0.55)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '0 10px 0 14px',
                  fontSize: 13,
                  fontWeight: active ? 500 : 400,
                  cursor: 'pointer',
                  transition: 'color 0.2s ease',
                  textAlign: 'left',
                }}
              >
                <span style={{ width: 18, display: 'inline-flex', justifyContent: 'center' }}>{item.icon}</span>
                <span>{isZh ? item.zh : item.en}</span>
                <div style={{ flex: 1 }} />
                {item.id === 'providers' && (
                  <span className="tabular" style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.45)' }}>
                    {state.config.enabled.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div style={{ flex: 1 }} />

        {/* Build stamp */}
        <div
          className="mono"
          style={{
            padding: '0 14px 4px',
            fontSize: 10,
            color: 'rgba(255,255,255,0.42)',
            lineHeight: 1.5,
          }}
        >
          <div>{state.version} (Win)</div>
          <div>{state.config.demoMode ? t(isZh, 'Preview mode', '演示模式') : t(isZh, 'Live mode', '实时模式')}</div>
        </div>
      </aside>

      {/* Main adaptive content pane */}
      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        {/* Frameless Windows top bar drag region + window controls */}
        <div
          className="app-drag"
          data-tauri-drag-region
          style={{
            height: 34,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingRight: 4,
            flexShrink: 0,
          }}
        >
          <div className="app-no-drag" style={{ display: 'flex', alignItems: 'center' }}>
            <WinCtrlBtn onClick={() => void window.quotabar?.windowControl('minimize')} title={t(isZh, 'Minimize', '最小化')}>
              <Minus size={13} />
            </WinCtrlBtn>
            <WinCtrlBtn onClick={() => void window.quotabar?.windowControl('maximize')} title={t(isZh, 'Maximize', '最大化')}>
              <Square size={11} />
            </WinCtrlBtn>
            <WinCtrlBtn danger onClick={() => void window.quotabar?.windowControl('close')} title={t(isZh, 'Close', '关闭')}>
              <X size={13} />
            </WinCtrlBtn>
          </div>
        </div>

        {/* Section heading */}
        <div
          style={{
            padding: '0 24px 16px',
            display: 'flex',
            alignItems: 'baseline',
            gap: 12,
            flexShrink: 0,
          }}
        >
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, whiteSpace: 'nowrap' }}>
            {isZh ? current.zh : current.en}
          </h1>
          <span
            style={{
              fontSize: 12,
              color: 'var(--settings-text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
            title={isZh ? current.subZh : current.subEn}
          >
            {isZh ? current.subZh : current.subEn}
          </span>
        </div>

        {/* Scrollable pane body */}
        <div className="scroll-hidden" style={{ flex: 1, padding: '0 24px 24px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {section === 'providers' && (
              <ProvidersPane
                state={state}
                isZh={isZh}
                isDark={isDark}
                initialExpanded={initialProvider}
                updateConfig={updateConfig}
              />
            )}
            {section === 'usage' && <UsagePane state={state} isZh={isZh} />}
            {section === 'status' && <StatusPane state={state} isZh={isZh} isDark={isDark} />}
            {section === 'appearance' && <AppearancePane state={state} isZh={isZh} updateConfig={updateConfig} />}
            {section === 'presentation' && <PresentationPane state={state} isZh={isZh} updateConfig={updateConfig} />}
            {section === 'alerts' && <AlertsPane state={state} isZh={isZh} updateConfig={updateConfig} />}
            {section === 'general' && <GeneralPane state={state} isZh={isZh} updateConfig={updateConfig} />}
            {section === 'about' && <AboutPane state={state} isZh={isZh} />}
          </div>
        </div>
      </main>
    </div>
  );
}

function WinCtrlBtn({
  children,
  onClick,
  title,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  danger?: boolean;
}) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        width: 38,
        height: 28,
        border: 'none',
        borderRadius: 5,
        background: hover ? (danger ? '#e5484d' : 'var(--settings-surface-strong)') : 'transparent',
        color: hover && danger ? '#fff' : 'var(--settings-text-secondary)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}
