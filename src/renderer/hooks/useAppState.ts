import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_CONFIG } from '../../shared/defaults';
import { DEFAULT_CURRENCY_RATES, resolveIsChinese } from '../../shared/format';
import { buildDemoCostSummary, buildDemoServiceStatus, buildDemoSnapshots } from '../../main/services/demoData';
import type { AppStateSnapshot, ProviderID, QuotaConfig } from '../../shared/types';

function makeBrowserFallbackState(): AppStateSnapshot {
  const isZh = resolveIsChinese('system');
  const demoSnaps = buildDemoSnapshots(isZh);
  const phases: AppStateSnapshot['phases'] = {};
  for (const [k, snap] of Object.entries(demoSnaps)) {
    if (snap) phases[k as ProviderID] = { kind: 'loaded', snapshot: snap };
  }
  return {
    version: '0.6.9',
    platform: 'win32',
    systemLocale: navigator.language || 'zh-CN',
    systemDark: window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true,
    config: structuredClone(DEFAULT_CONFIG),
    phases,
    serviceStatus: buildDemoServiceStatus(isZh),
    history: {
      claude: [38, 41, 45, 52, 56, 61, 64],
      codex: [54, 60, 66, 71, 75, 79, 83],
      cursor: [30, 35, 38, 41, 44, 47, 49],
    },
    cost: buildDemoCostSummary(),
    logsReady: true,
    isForceRefreshing: false,
    loadingProviders: [],
    lastRefreshAt: new Date().toISOString(),
    nextRefreshAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    currencyRates: { ...DEFAULT_CURRENCY_RATES },
    configuredMap: {
      claude: { configured: true, hasStoredCredential: false, sourceSummary: '~/.claude/.credentials.json' },
      codex: { configured: true, hasStoredCredential: false, sourceSummary: '~/.codex/auth.json' },
      cursor: { configured: true, hasStoredCredential: false, sourceSummary: 'Cursor AppData' },
      antigravity: { configured: true, hasStoredCredential: false, sourceSummary: '~/.gemini/oauth_creds.json' },
      deepseek: { configured: true, hasStoredCredential: true, sourceSummary: 'DPAPI Keychain' },
    },
    displays: [
      {
        id: 1,
        label: isZh ? '显示器 1（主屏）' : 'Display 1 (Primary)',
        primary: true,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workArea: { x: 0, y: 0, width: 1920, height: 1040 },
      },
    ],
    recentResets: [],
    tick: 1,
  };
}

export function useAppState() {
  const [state, setState] = useState<AppStateSnapshot | null>(() =>
    typeof window !== 'undefined' && !window.quotabar ? makeBrowserFallbackState() : null
  );

  useEffect(() => {
    if (!window.quotabar) return;
    let alive = true;
    window.quotabar.getState().then((s) => {
      if (alive) setState(s);
    });
    const unsub = window.quotabar.onStateChange((s) => {
      if (alive) setState(s);
    });
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const updateConfig = useCallback(async (patch: Partial<QuotaConfig>) => {
    if (window.quotabar) {
      const next = await window.quotabar.updateConfig(patch);
      setState(next);
      return next;
    }
    setState((prev) =>
      prev
        ? {
            ...prev,
            config: {
              ...prev.config,
              ...patch,
              alerts: patch.alerts ? { ...prev.config.alerts, ...patch.alerts } : prev.config.alerts,
              proxy: patch.proxy ? { ...prev.config.proxy, ...patch.proxy } : prev.config.proxy,
            },
          }
        : prev
    );
    return null;
  }, []);

  const isZh = state ? resolveIsChinese(state.config.language, state.systemLocale) : true;
  const isDark = state
    ? state.config.theme === 'dark' || (state.config.theme === 'system' && state.systemDark)
    : true;

  return { state, setState, updateConfig, isZh, isDark };
}
