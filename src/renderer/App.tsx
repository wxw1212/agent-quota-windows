import React, { useEffect, useState } from 'react';
import { useAppState } from './hooks/useAppState';
import { useClickThrough } from './hooks/useClickThrough';
import { MenuPanel } from './surfaces/MenuPanel';
import { DynamicIsland } from './surfaces/DynamicIsland';
import { EdgeDock } from './surfaces/EdgeDock';
import { DockCallout } from './surfaces/DockCallout';
import { DesktopWidget } from './surfaces/DesktopWidget';
import { SettingsWindow } from './settings/SettingsWindow';
import { ShareStudio } from './surfaces/ShareStudio';

function parseHashRoute(): string {
  return window.location.hash.replace(/^#\/?/, '') || 'panel';
}

export function App() {
  const [route, setRoute] = useState(parseHashRoute);
  const { state, updateConfig, isZh, isDark } = useAppState();
  const isOverlay = route === 'island' || route === 'dock' || route === 'dock-callout' || route.startsWith('widget/');
  useClickThrough(isOverlay);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (!state) return null;

  if (route === 'settings') {
    return <SettingsWindow state={state} isZh={isZh} isDark={isDark} updateConfig={updateConfig} />;
  }
  if (route === 'island') {
    return <DynamicIsland state={state} isZh={isZh} updateConfig={updateConfig} />;
  }
  if (route === 'dock') {
    return <EdgeDock state={state} isZh={isZh} updateConfig={updateConfig} />;
  }
  if (route === 'dock-callout') {
    return <DockCallout state={state} isZh={isZh} updateConfig={updateConfig} />;
  }
  if (route.startsWith('widget/')) {
    const cardId = decodeURIComponent(route.slice('widget/'.length));
    return <DesktopWidget state={state} cardId={cardId} isZh={isZh} updateConfig={updateConfig} />;
  }
  if (route === 'share') {
    return <ShareStudio state={state} isZh={isZh} updateConfig={updateConfig} />;
  }
  if (route === 'showcase') {
    return (
      <div
        className="scroll-hidden"
        style={{
          width: '100%',
          height: '100%',
          overflowY: 'auto',
          background: '#101112',
          padding: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          color: '#fff',
        }}
      >
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start', flexShrink: 0 }}>
          <div style={{ height: 640 }}>
            <MenuPanel state={state} isZh={isZh} updateConfig={updateConfig} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <DesktopWidget
              state={state}
              isZh={isZh}
              updateConfig={updateConfig}
              previewCard={{ id: 'p1', style: 'focus', size: 'medium', provider: 'claude', x: 0, y: 0 }}
            />
            <DesktopWidget
              state={state}
              isZh={isZh}
              updateConfig={updateConfig}
              previewCard={{ id: 'p2', style: 'trend', size: 'medium', provider: null, x: 0, y: 0 }}
            />
          </div>
        </div>
        <div style={{ height: 680, flexShrink: 0, borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.12)' }}>
          <SettingsWindow state={state} isZh={isZh} isDark={isDark} updateConfig={updateConfig} />
        </div>
      </div>
    );
  }

  return <MenuPanel state={state} isZh={isZh} updateConfig={updateConfig} />;
}
