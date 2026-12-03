import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  Notification,
  screen,
  shell,
  Tray,
} from 'electron';
import { DEFAULT_CURRENCY_RATES, formatPercent, resolveIsChinese, t } from '../shared/format';
import { selectDualHorizons, selectHeadlineWindow } from '../shared/defaults';
import { PROVIDER_MAP } from '../shared/providers';
import { alertBand, shownPercent } from '../shared/usageRamp';
import type {
  AppStateSnapshot,
  CostSummary,
  DeskCard,
  DisplayInfo,
  ProviderID,
  ProviderPhase,
  QuotaConfig,
  ResetFlash,
  ServiceStatus,
} from '../shared/types';
import type { SettingsSection } from '../shared/ipc';
import { ConfigStore } from './services/configStore';
import { applyProxyConfig, httpRequest } from './services/httpClient';
import { detectConfiguredProviders, fetchProviderLive } from './providers/providerEngine';
import { scanLocalSessionLogs } from './services/costEstimator';
import { fetchServiceStatus, STATUS_SUPPORTED_PROVIDERS } from './services/statusPages';
import { LocalAPIServer } from './services/localApiServer';
import { renderTrayIcon } from './services/trayIconRenderer';
import { buildDemoCostSummary, buildDemoServiceStatus, buildDemoSnapshots } from './services/demoData';

const APP_VERSION = '0.6.9';
const IS_DEV = Boolean(process.env.VITE_DEV_SERVER_URL);
const PRELOAD_PATH = path.join(__dirname, '../preload/index.js');

function pageURL(route: string): string {
  if (IS_DEV) {
    return `${process.env.VITE_DEV_SERVER_URL}#/${route}`;
  }
  const indexHtml = path.join(__dirname, '../../dist/index.html');
  return `file://${indexHtml.replace(/\\/g, '/')}#/${route}`;
}

class QuotaBarController {
  private configStore!: ConfigStore;
  private localAPI!: LocalAPIServer;
  private tray: Tray | null = null;

  private menuPanel: BrowserWindow | null = null;
  private settingsWin: BrowserWindow | null = null;
  private shareWin: BrowserWindow | null = null;
  private islandWin: BrowserWindow | null = null;
  private dockWin: BrowserWindow | null = null;
  private dockCalloutWin: BrowserWindow | null = null;
  private widgetWins = new Map<string, BrowserWindow>();

  private phases: Partial<Record<ProviderID, ProviderPhase>> = {};
  private serviceStatus: Partial<Record<ProviderID, ServiceStatus>> = {};
  private history: Partial<Record<ProviderID, number[]>> = {};
  private cost: CostSummary = buildDemoCostSummary();
  private logsReady = false;
  private isForceRefreshing = false;
  private loadingProviders = new Set<ProviderID>();
  private lastRefreshAt?: string;
  private nextRefreshAt = new Date(Date.now() + 5 * 60_000).toISOString();
  private currencyRates: Record<string, number> = { ...DEFAULT_CURRENCY_RATES };
  private recentResets: ResetFlash[] = [];
  private notifiedAlerts = new Set<string>();
  private tick = 0;

  private refreshTimer: NodeJS.Timeout | null = null;
  private menuPanelHeight = 560;
  private islandExpanded = false;
  private dockExpanded = false;
  private dockCalloutHovered = false;
  private dockCalloutYOffset = 0;
  private dockCalloutWidth = 286;
  private dockCalloutHeight = 250;
  private dockHideTimer: NodeJS.Timeout | null = null;

  async start(): Promise<void> {
    this.configStore = new ConfigStore();
    this.localAPI = new LocalAPIServer(() => this.snapshot());
    await applyProxyConfig(this.configStore.get().proxy);

    this.registerIPC();
    this.createTray();
    this.registerHotkey();
    this.applyLaunchAtLogin();
    this.localAPI.apply(this.configStore.get().localAPIEnabled, this.configStore.get().localAPIPort);

    nativeTheme.on('updated', () => {
      this.updateTrayIcon();
      this.broadcast();
    });

    screen.on('display-added', () => this.onDisplaysChanged());
    screen.on('display-removed', () => this.onDisplaysChanged());
    screen.on('display-metrics-changed', () => this.onDisplaysChanged());

    this.syncSurfaces();
    await this.refreshAll(false);
    this.fetchExchangeRates().catch(() => {});
    this.scheduleRefresh();

    // Show menu panel on first launch so user immediately sees QuotaBar on Windows!
    setTimeout(() => {
      this.openMenuPanel();
    }, 350);
  }

  private get isZh(): boolean {
    return resolveIsChinese(this.configStore.get().language, app.getLocale());
  }

  private getDisplays(): DisplayInfo[] {
    const primary = screen.getPrimaryDisplay();
    return screen.getAllDisplays().map((d, idx) => ({
      id: d.id,
      label: d.label || `${t(this.isZh, 'Display', '显示器')} ${idx + 1}${d.id === primary.id ? t(this.isZh, ' (Primary)', '（主屏）') : ''}`,
      primary: d.id === primary.id,
      bounds: d.bounds,
      workArea: d.workArea,
    }));
  }

  private getTargetDisplay() {
    const wanted = this.configStore.get().displayId;
    if (wanted != null) {
      const found = screen.getAllDisplays().find((d) => d.id === wanted);
      if (found) return found;
    }
    return screen.getPrimaryDisplay();
  }

  private snapshot(): AppStateSnapshot {
    return {
      version: APP_VERSION,
      platform: process.platform,
      systemLocale: app.getLocale(),
      systemDark: nativeTheme.shouldUseDarkColors,
      config: this.configStore.get(),
      phases: this.phases,
      serviceStatus: this.serviceStatus,
      history: this.history,
      cost: this.cost,
      logsReady: this.logsReady,
      isForceRefreshing: this.isForceRefreshing,
      loadingProviders: Array.from(this.loadingProviders),
      lastRefreshAt: this.lastRefreshAt,
      nextRefreshAt: this.nextRefreshAt,
      currencyRates: this.currencyRates,
      configuredMap: detectConfiguredProviders(this.configStore),
      displays: this.getDisplays(),
      recentResets: this.recentResets.filter((r) => Date.now() - r.at < 120_000),
      tick: this.tick,
    };
  }

  private broadcast(): void {
    this.tick++;
    const snap = this.snapshot();
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('qb:state', snap);
      }
    }
    this.updateTrayIcon();
  }

  private createTray(): void {
    const icon = renderTrayIcon({
      mode: 'logo',
      style: 'dual',
      meterMode: 'remaining',
      level: 'none',
      darkTaskbar: nativeTheme.shouldUseDarkColors,
    });
    this.tray = new Tray(icon);
    this.tray.setToolTip('QuotaBar');
    this.tray.on('click', () => this.toggleMenuPanel());
    this.tray.on('right-click', () => {
      const zh = this.isZh;
      const menu = Menu.buildFromTemplate([
        { label: t(zh, 'Open QuotaBar Panel', '打开 QuotaBar 面板'), click: () => this.openMenuPanel() },
        { label: t(zh, 'Refresh Everything', '全部刷新'), click: () => void this.refreshAll(true) },
        { type: 'separator' },
        { label: t(zh, 'Share Usage Card…', '分享用量卡片…'), click: () => this.openShareStudio() },
        { label: t(zh, 'Settings…', '设置…'), click: () => this.openSettings() },
        { type: 'separator' },
        { label: t(zh, 'Quit QuotaBar', '退出 QuotaBar'), click: () => app.quit() },
      ]);
      this.tray?.popUpContextMenu(menu);
    });
  }

  private updateTrayIcon(): void {
    if (!this.tray) return;
    const cfg = this.configStore.get();
    const sel = (cfg.selected && cfg.enabled.includes(cfg.selected) ? cfg.selected : cfg.enabled[0]) ?? 'claude';
    const phase = this.phases[sel];
    const snap = phase && (phase.kind === 'loaded' || phase.kind === 'stale') ? phase.snapshot : undefined;
    const horizons = selectDualHorizons(snap);
    const headline = selectHeadlineWindow(snap, cfg.headlineWindows[sel]);
    const used = headline?.usedPercent ?? horizons.headline;
    const level = alertBand(used, cfg.alerts);

    const img = renderTrayIcon({
      mode: cfg.iconMode === 'hidden' ? 'logo' : cfg.iconMode,
      style: cfg.iconStyle,
      meterMode: cfg.meterMode,
      level,
      shortUsed: horizons.short,
      longUsed: horizons.long,
      headlineUsed: used,
      darkTaskbar: nativeTheme.shouldUseDarkColors,
    });
    this.tray.setImage(img);

    const meta = PROVIDER_MAP[sel];
    const name = this.isZh ? meta.nameZh : meta.nameEn;
    const pctText =
      used !== undefined
        ? `${formatPercent(shownPercent(used, cfg.meterMode))} ${cfg.meterMode === 'used' ? t(this.isZh, 'used', '已用') : t(this.isZh, 'left', '剩余')}`
        : '—';
    this.tray.setToolTip(`QuotaBar · ${name} ${pctText}`);
  }

  private registerHotkey(): void {
    globalShortcut.unregisterAll();
    const hk = this.configStore.get().hotkey;
    if (!hk) return;
    try {
      globalShortcut.register(hk, () => this.toggleMenuPanel());
    } catch {
      // invalid accelerator
    }
  }

  private applyLaunchAtLogin(): void {
    try {
      app.setLoginItemSettings({ openAtLogin: this.configStore.get().launchAtLogin });
    } catch {
      // ignore in dev mode
    }
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    const mins = Math.max(1, this.configStore.get().refreshMinutes || 5);
    const intervalMs = mins * 60_000;
    this.nextRefreshAt = new Date(Date.now() + intervalMs).toISOString();
    this.refreshTimer = setInterval(() => {
      this.nextRefreshAt = new Date(Date.now() + intervalMs).toISOString();
      void this.refreshAll(false);
    }, intervalMs);
  }

  private async fetchExchangeRates(): Promise<void> {
    try {
      const res = await httpRequest('https://open.er-api.com/v6/latest/USD', { timeoutMs: 8000 });
      if (!res.ok) return;
      const body = res.json<any>();
      if (body?.rates && typeof body.rates === 'object') {
        this.currencyRates = { ...DEFAULT_CURRENCY_RATES, ...body.rates };
        this.broadcast();
      }
    } catch {
      // keep defaults
    }
  }

  async refreshAll(force: boolean): Promise<void> {
    if (force) this.isForceRefreshing = true;
    const cfg = this.configStore.get();
    this.broadcast();

    if (cfg.demoMode) {
      const demoSnaps = buildDemoSnapshots(this.isZh);
      for (const id of cfg.enabled) {
        const snap = demoSnaps[id];
        if (snap) {
          this.recordSnapshot(id, snap);
        } else {
          this.phases[id] = {
            kind: 'notice',
            message: t(this.isZh, PROVIDER_MAP[id].setupHintEn, PROVIDER_MAP[id].setupHintZh),
          };
        }
      }
      this.serviceStatus = buildDemoServiceStatus(this.isZh);
      this.cost = buildDemoCostSummary();
      this.logsReady = true;
      this.lastRefreshAt = new Date().toISOString();
      this.isForceRefreshing = false;
      this.broadcast();
      return;
    }

    // Live mode: fetch providers, status pages, and scan local session logs in parallel
    await Promise.all([
      ...cfg.enabled.map((id) => this.refreshProvider(id)),
      this.refreshStatuses(),
      this.refreshCostLogs(),
    ]);

    this.lastRefreshAt = new Date().toISOString();
    this.isForceRefreshing = false;
    this.broadcast();
  }

  async refreshProvider(id: ProviderID): Promise<void> {
    const cfg = this.configStore.get();
    if (cfg.demoMode) {
      const demo = buildDemoSnapshots(this.isZh)[id];
      if (demo) this.recordSnapshot(id, demo);
      this.broadcast();
      return;
    }

    this.loadingProviders.add(id);
    if (!this.phases[id]) this.phases[id] = { kind: 'loading' };
    this.broadcast();

    try {
      const snap = await fetchProviderLive(id, this.configStore, this.isZh);
      this.recordSnapshot(id, snap);
    } catch (err: any) {
      const msg = err?.message || String(err);
      const prev = this.phases[id];
      if (prev && (prev.kind === 'loaded' || prev.kind === 'stale')) {
        this.phases[id] = { kind: 'stale', snapshot: prev.snapshot, error: msg };
      } else {
        this.phases[id] = { kind: 'failed', message: msg };
      }
    } finally {
      this.loadingProviders.delete(id);
      this.broadcast();
    }
  }

  private recordSnapshot(id: ProviderID, snap: import('../shared/types').UsageSnapshot): void {
    const prevPhase = this.phases[id];
    const prevSnap = prevPhase && (prevPhase.kind === 'loaded' || prevPhase.kind === 'stale') ? prevPhase.snapshot : undefined;

    // Detect quota resets & alert crossings
    const cfg = this.configStore.get();
    if (prevSnap) {
      for (const w of snap.windows) {
        const old = prevSnap.windows.find((ow) => ow.id === w.id);
        if (old?.usedPercent !== undefined && w.usedPercent !== undefined && old.usedPercent - w.usedPercent >= 25) {
          this.recentResets.push({ provider: id, windowId: w.id, at: Date.now() });
          if (
            cfg.alerts.notificationsEnabled &&
            (cfg.alerts.resetNotify === 'always' || (cfg.alerts.resetNotify === 'afterHeavyUse' && old.usedPercent >= 90))
          ) {
            this.notify(
              `${this.isZh ? PROVIDER_MAP[id].nameZh : PROVIDER_MAP[id].nameEn}`,
              t(this.isZh, `${w.title} quota has reset.`, `${w.title} 额度已重置。`)
            );
          }
        }
      }
    }

    if (cfg.alerts.notificationsEnabled) {
      for (const w of snap.windows) {
        if (w.usedPercent === undefined) continue;
        const band = alertBand(w.usedPercent, cfg.alerts);
        if (band !== 'none') {
          const key = `${id}:${w.id}:${band}:${w.resetsAt ?? ''}`;
          if (!this.notifiedAlerts.has(key)) {
            this.notifiedAlerts.add(key);
            const name = this.isZh ? PROVIDER_MAP[id].nameZh : PROVIDER_MAP[id].nameEn;
            const left = formatPercent(100 - w.usedPercent);
            this.notify(
              `${name} · ${band === 'critical' ? t(this.isZh, 'Critical quota', '额度告急') : t(this.isZh, 'Quota warning', '额度提醒')}`,
              t(this.isZh, `${w.title}: ${left} remaining`, `${w.title}：剩余 ${left}`)
            );
          }
        }
      }
    }

    this.phases[id] = { kind: 'loaded', snapshot: snap };
    const headline = selectHeadlineWindow(snap)?.usedPercent;
    if (headline !== undefined) {
      const arr = this.history[id] ?? [];
      arr.push(headline);
      if (arr.length > 40) arr.shift();
      this.history[id] = arr;
    }
  }

  private notify(title: string, body: string): void {
    try {
      if (Notification.isSupported()) {
        new Notification({ title, body, silent: false }).show();
      }
    } catch {
      // ignore
    }
  }

  private async refreshStatuses(): Promise<void> {
    const enabled = this.configStore.get().enabled;
    const targets = STATUS_SUPPORTED_PROVIDERS.filter((id) => enabled.includes(id) || id === 'claude' || id === 'codex');
    await Promise.all(
      targets.map(async (id) => {
        const s = await fetchServiceStatus(id, this.isZh);
        if (s) this.serviceStatus[id] = s;
      })
    );
  }

  private async refreshCostLogs(): Promise<void> {
    try {
      const summary = await scanLocalSessionLogs();
      this.cost = summary;
      this.logsReady = true;
    } catch {
      this.logsReady = true;
    }
  }

  // MARK: - Window Surfaces

  private createTransparentWindow(opts: Electron.BrowserWindowConstructorOptions): BrowserWindow {
    const win = new BrowserWindow({
      transparent: true,
      frame: false,
      resizable: false,
      skipTaskbar: true,
      hasShadow: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: PRELOAD_PATH,
        contextIsolation: true,
        nodeIntegration: false,
      },
      ...opts,
    });
    return win;
  }

  toggleMenuPanel(): void {
    if (this.menuPanel && !this.menuPanel.isDestroyed() && this.menuPanel.isVisible()) {
      this.closeMenuPanel();
    } else {
      this.openMenuPanel();
    }
  }

  openMenuPanel(): void {
    const width = 372;
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const work = display.workArea;
    const maxHeight = Math.min(work.height - 24, 720);
    const height = Math.min(Math.max(this.menuPanelHeight, 220), maxHeight);

    const trayBounds = this.tray?.getBounds();
    let x = work.x + work.width - width - 12;
    if (trayBounds && trayBounds.width > 0) {
      x = Math.round(trayBounds.x + trayBounds.width / 2 - width / 2);
    }
    x = Math.max(work.x + 8, Math.min(x, work.x + work.width - width - 8));
    const y = work.y + work.height - height - 10;

    if (!this.menuPanel || this.menuPanel.isDestroyed()) {
      this.menuPanel = this.createTransparentWindow({
        width,
        height,
        x,
        y,
        alwaysOnTop: true,
        show: false,
      });
      this.menuPanel.loadURL(pageURL('panel'));
      this.menuPanel.on('blur', () => {
        if (this.menuPanel && !this.menuPanel.isDestroyed() && this.menuPanel.isVisible()) {
          this.menuPanel.hide();
        }
      });
      this.menuPanel.once('ready-to-show', () => {
        if (!this.menuPanel || this.menuPanel.isDestroyed()) return;
        const b = this.menuPanel.getBounds();
        const disp = screen.getDisplayMatching(b);
        const wArea = disp.workArea;
        const maxH = Math.min(wArea.height - 24, 720);
        const nextH = Math.min(Math.max(this.menuPanelHeight, 220), maxH);
        const nextY = wArea.y + wArea.height - nextH - 10;
        this.menuPanel.setBounds({ x: b.x, y: nextY, width: b.width, height: nextH });
        this.menuPanel.show();
        this.menuPanel.focus();
      });
    } else {
      this.menuPanel.setBounds({ x, y, width, height });
      this.menuPanel.show();
      this.menuPanel.focus();
    }
  }

  closeMenuPanel(): void {
    if (this.menuPanel && !this.menuPanel.isDestroyed()) {
      this.menuPanel.hide();
    }
  }

  resizeMenuPanel(contentHeight: number): void {
    this.menuPanelHeight = Math.round(contentHeight);
    if (!this.menuPanel || this.menuPanel.isDestroyed() || !this.menuPanel.isVisible()) return;
    const bounds = this.menuPanel.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const work = display.workArea;
    const maxHeight = Math.min(work.height - 24, 720);
    const nextH = Math.min(Math.max(this.menuPanelHeight, 220), maxHeight);
    if (Math.abs(nextH - bounds.height) < 2) return;
    const nextY = work.y + work.height - nextH - 10;
    this.menuPanel.setBounds({ x: bounds.x, y: nextY, width: bounds.width, height: nextH });
  }

  private appIconPath(): string {
    const distIcon = path.join(__dirname, '../../dist/icon.png');
    if (fs.existsSync(distIcon)) return distIcon;
    return path.join(__dirname, '../../public/icon.png');
  }

  openSettings(section?: SettingsSection, provider?: ProviderID): void {
    this.closeMenuPanel();
    if (!this.settingsWin || this.settingsWin.isDestroyed()) {
      this.settingsWin = new BrowserWindow({
        width: 880,
        height: 700,
        minWidth: 840,
        minHeight: 620,
        frame: false,
        titleBarStyle: 'hidden',
        backgroundColor: '#000000',
        icon: this.appIconPath(),
        webPreferences: {
          preload: PRELOAD_PATH,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      this.settingsWin.loadURL(pageURL('settings'));
      this.settingsWin.webContents.once('did-finish-load', () => {
        if (section || provider) {
          this.settingsWin?.webContents.send('qb:settingsNavigate', { section, provider });
        }
      });
    } else {
      this.settingsWin.show();
      this.settingsWin.focus();
      if (section || provider) {
        this.settingsWin.webContents.send('qb:settingsNavigate', { section, provider });
      }
    }
  }

  openShareStudio(): void {
    this.closeMenuPanel();
    if (!this.shareWin || this.shareWin.isDestroyed()) {
      this.shareWin = new BrowserWindow({
        width: 840,
        height: 660,
        minWidth: 760,
        minHeight: 600,
        frame: false,
        backgroundColor: '#1c1c1e',
        icon: this.appIconPath(),
        webPreferences: {
          preload: PRELOAD_PATH,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      this.shareWin.loadURL(pageURL('share'));
    } else {
      this.shareWin.show();
      this.shareWin.focus();
    }
  }

  private syncSurfaces(): void {
    const cfg = this.configStore.get();
    this.syncIsland(cfg.presentation === 'island');
    this.syncEdgeDock(cfg.presentation === 'edgeDock');
    this.syncDesktopWidgets(cfg.widgetEnabled);
  }

  private syncIsland(visible: boolean): void {
    if (!visible) {
      if (this.islandWin && !this.islandWin.isDestroyed()) {
        this.islandWin.destroy();
      }
      this.islandWin = null;
      this.islandExpanded = false;
      return;
    }

    const display = this.getTargetDisplay();
    const bounds = display.bounds;
    const cfg = this.configStore.get();
    const collapsedW = cfg.islandIconsOnly ? 186 : 330;
    const collapsedH = 56;
    const w = this.islandExpanded ? (cfg.islandWidePanel ? 820 : 692) : collapsedW;
    const h = this.islandExpanded ? 310 : collapsedH;
    const x = Math.round(bounds.x + (bounds.width - w) / 2);
    const y = bounds.y;

    if (!this.islandWin || this.islandWin.isDestroyed()) {
      this.islandWin = this.createTransparentWindow({
        width: w,
        height: h,
        x,
        y,
        alwaysOnTop: true,
        focusable: true,
      });
      this.islandWin.setAlwaysOnTop(true, 'screen-saver');
      this.islandWin.loadURL(pageURL('island'));
    } else {
      this.islandWin.setBounds({ x, y, width: w, height: h });
    }
  }

  private setIslandExpanded(expanded: boolean, reqH?: number, reqW?: number): void {
    if (!this.islandWin || this.islandWin.isDestroyed()) {
      this.islandExpanded = expanded;
      return;
    }
    // A stale expand request (e.g. a resize report that was in flight when the watchdog
    // folded the panel) must not reopen it once the pointer has gone.
    if (expanded && !this.islandExpanded && !QuotaBarController.cursorInside(this.islandWin.getBounds(), 6)) {
      return;
    }
    this.islandExpanded = expanded;
    const display = this.getTargetDisplay();
    const bounds = display.bounds;
    const cfg = this.configStore.get();
    const w = expanded ? (reqW ?? (cfg.islandWidePanel ? 820 : 692)) : cfg.islandIconsOnly ? 186 : 330;
    const h = expanded ? Math.min(reqH ?? 310, bounds.height - 80) : 56;
    const x = Math.round(bounds.x + (bounds.width - w) / 2);
    this.islandWin.setBounds({ x, y: bounds.y, width: w, height: h });
    if (expanded) this.ensureOverlayWatch();
  }

  // MARK: - Overlay hover watchdog
  //
  // Transparent overlay windows are click-through in their empty areas, and on Windows
  // Chromium does not reliably deliver `mouseleave` once the pointer exits such a window
  // (especially a non-focusable one). Like the macOS original's global mouse monitors,
  // the main process polls the cursor and folds whatever the pointer has left.

  private overlayWatchTimer: NodeJS.Timeout | null = null;
  private islandOutsideSince = 0;
  private dockOutsideSince = 0;

  private static cursorInside(b: Electron.Rectangle, slack = 2): boolean {
    const p = screen.getCursorScreenPoint();
    return p.x >= b.x - slack && p.x < b.x + b.width + slack && p.y >= b.y - slack && p.y < b.y + b.height + slack;
  }

  private ensureOverlayWatch(): void {
    if (this.overlayWatchTimer) return;
    this.islandOutsideSince = 0;
    this.dockOutsideSince = 0;
    this.overlayWatchTimer = setInterval(() => this.overlayWatchTick(), 80);
  }

  private overlayWatchTick(): void {
    const now = Date.now();
    let active = false;

    // Top island: fold once the pointer has been off the panel for 300ms.
    const island = this.islandWin && !this.islandWin.isDestroyed() ? this.islandWin : null;
    if (island && this.islandExpanded) {
      active = true;
      if (QuotaBarController.cursorInside(island.getBounds())) {
        this.islandOutsideSince = 0;
      } else if (!this.islandOutsideSince) {
        this.islandOutsideSince = now;
      } else if (now - this.islandOutsideSince >= 300) {
        this.islandOutsideSince = 0;
        this.setIslandExpanded(false);
        island.webContents.send('qb:overlayCollapse');
      }
    }

    // Edge dock + its callout: fold once the pointer is off both for 320ms.
    const dock = this.dockWin && !this.dockWin.isDestroyed() ? this.dockWin : null;
    const callout = this.dockCalloutWin && !this.dockCalloutWin.isDestroyed() ? this.dockCalloutWin : null;
    const calloutVisible = !!callout && callout.isVisible();
    const alwaysVisible = this.configStore.get().dockAlwaysVisible;
    const dockOpen = this.dockExpanded && !alwaysVisible;
    if (dock && (dockOpen || calloutVisible)) {
      active = true;
      const onDock = QuotaBarController.cursorInside(dock.getBounds());
      const onCallout = calloutVisible && QuotaBarController.cursorInside(callout!.getBounds());
      this.dockCalloutHovered = !!onCallout;
      if (onDock || onCallout) {
        this.dockOutsideSince = 0;
      } else if (!this.dockOutsideSince) {
        this.dockOutsideSince = now;
      } else if (now - this.dockOutsideSince >= 320) {
        this.dockOutsideSince = 0;
        if (this.dockHideTimer) {
          clearTimeout(this.dockHideTimer);
          this.dockHideTimer = null;
        }
        if (calloutVisible) callout!.hide();
        if (dockOpen) {
          this.dockExpanded = false;
          this.syncEdgeDock(this.configStore.get().presentation === 'edgeDock');
        }
        dock.webContents.send('qb:overlayCollapse');
      }
    }

    if (!active && this.overlayWatchTimer) {
      clearInterval(this.overlayWatchTimer);
      this.overlayWatchTimer = null;
    }
  }

  private syncEdgeDock(visible: boolean): void {
    if (!visible) {
      if (this.dockHideTimer) {
        clearTimeout(this.dockHideTimer);
        this.dockHideTimer = null;
      }
      if (this.dockWin && !this.dockWin.isDestroyed()) this.dockWin.destroy();
      if (this.dockCalloutWin && !this.dockCalloutWin.isDestroyed()) this.dockCalloutWin.destroy();
      this.dockWin = null;
      this.dockCalloutWin = null;
      this.dockExpanded = false;
      this.dockCalloutHovered = false;
      return;
    }

    const cfg = this.configStore.get();
    const display = this.getTargetDisplay();
    const work = display.workArea;
    const hiddenDock = new Set(cfg.hiddenProviders.dock ?? []);
    const dockProviders =
      cfg.dockPin && cfg.enabled.includes(cfg.dockPin)
        ? [cfg.dockPin]
        : cfg.enabled.filter((id) => !hiddenDock.has(id));
    const count = Math.max(1, dockProviders.length);
    const open = this.dockExpanded || cfg.dockAlwaysVisible;
    const w = open ? 74 : 18;
    const h = open ? Math.min(work.height - 48, 14 + count * 68) : 92;
    const x = cfg.dockEdge === 'left' ? work.x : work.x + work.width - w;
    const y = Math.round(work.y + (work.height - h) / 2);

    if (!this.dockWin || this.dockWin.isDestroyed()) {
      this.dockWin = this.createTransparentWindow({
        width: w,
        height: h,
        x,
        y,
        alwaysOnTop: true,
        focusable: false,
      });
      this.dockWin.setAlwaysOnTop(true, 'floating');
      this.dockWin.loadURL(pageURL('dock'));
    } else {
      this.dockWin.setBounds({ x, y, width: w, height: h });
    }
  }

  private cursorOnDockOrCallout(): boolean {
    const dock = this.dockWin && !this.dockWin.isDestroyed() ? this.dockWin : null;
    const callout = this.dockCalloutWin && !this.dockCalloutWin.isDestroyed() ? this.dockCalloutWin : null;
    if (dock && QuotaBarController.cursorInside(dock.getBounds())) return true;
    return !!callout && callout.isVisible() && QuotaBarController.cursorInside(callout.getBounds());
  }

  private setDockExpanded(expanded: boolean): void {
    if (expanded && this.dockHideTimer) {
      clearTimeout(this.dockHideTimer);
      this.dockHideTimer = null;
    }
    // The renderer's own leave detection is unreliable on Windows; trust geometry.
    if (!expanded && this.cursorOnDockOrCallout()) {
      return;
    }
    this.dockExpanded = expanded;
    if (!expanded && this.dockCalloutWin && !this.dockCalloutWin.isDestroyed()) {
      this.dockCalloutWin.hide();
    }
    this.syncEdgeDock(this.configStore.get().presentation === 'edgeDock');
    if (expanded) this.ensureOverlayWatch();
    else this.dockWin?.webContents.send('qb:overlayCollapse');
  }

  private estimateCalloutHeight(provider: ProviderID, detail: boolean): number {
    const phase = this.phases[provider];
    const snap = phase && (phase.kind === 'loaded' || phase.kind === 'stale') ? phase.snapshot : undefined;
    const winCount = snap?.windows.length ?? 0;
    if (winCount === 0) return detail ? 170 : 120;
    // Header (30) + outer padding (28) + each QuotaRow (~62) + gaps (10)
    const rowsH = winCount * 62 + Math.max(0, winCount - 1) * 10;
    const extra = detail ? 28 : 0;
    return Math.min(540, Math.max(140, 58 + rowsH + extra));
  }

  private layoutDockCallout(width: number, height: number): { x: number; y: number; width: number; height: number } {
    const cfg = this.configStore.get();
    const dockBounds = this.dockWin?.getBounds() ?? { x: 0, y: 0, width: 84, height: 200 };
    const work = this.getTargetDisplay().workArea;
    const maxH = Math.min(work.height - 24, 560);
    const clampedH = Math.min(Math.max(Math.round(height), 96), maxH);
    const x = cfg.dockEdge === 'left' ? dockBounds.x + dockBounds.width + 8 : dockBounds.x - width - 8;
    const y = Math.max(work.y + 8, Math.min(Math.round(dockBounds.y + this.dockCalloutYOffset - 24), work.y + work.height - clampedH - 8));
    return { x, y, width, height: clampedH };
  }

  private showDockCallout(provider: ProviderID | null, yOffset = 0, detail = false): void {
    if (!provider || !this.dockWin || this.dockWin.isDestroyed()) {
      if (this.dockHideTimer) clearTimeout(this.dockHideTimer);
      this.dockHideTimer = setTimeout(() => {
        this.dockHideTimer = null;
        const callout = this.dockCalloutWin && !this.dockCalloutWin.isDestroyed() ? this.dockCalloutWin : null;
        if (callout && callout.isVisible() && QuotaBarController.cursorInside(callout.getBounds())) return;
        callout?.hide();
      }, 220);
      return;
    }

    if (this.dockHideTimer) {
      clearTimeout(this.dockHideTimer);
      this.dockHideTimer = null;
    }
    this.ensureOverlayWatch();

    this.dockCalloutYOffset = yOffset;
    this.dockCalloutWidth = detail ? 332 : 286;
    this.dockCalloutHeight = this.estimateCalloutHeight(provider, detail);
    const bounds = this.layoutDockCallout(this.dockCalloutWidth, this.dockCalloutHeight);

    if (!this.dockCalloutWin || this.dockCalloutWin.isDestroyed()) {
      this.dockCalloutWin = this.createTransparentWindow({
        ...bounds,
        alwaysOnTop: true,
        focusable: false,
        show: false,
      });
      this.dockCalloutWin.setAlwaysOnTop(true, 'floating');
      this.dockCalloutWin.loadURL(pageURL('dock-callout'));
      this.dockCalloutWin.webContents.once('did-finish-load', () => {
        this.dockCalloutWin?.webContents.send('qb:dockCallout', { provider, detail });
        this.dockCalloutWin?.showInactive();
      });
    } else {
      this.dockCalloutWin.setBounds(bounds);
      this.dockCalloutWin.webContents.send('qb:dockCallout', { provider, detail });
      if (!this.dockCalloutWin.isVisible()) this.dockCalloutWin.showInactive();
    }
  }

  private resizeDockCallout(contentHeight: number): void {
    if (!this.dockCalloutWin || this.dockCalloutWin.isDestroyed()) return;
    if (!Number.isFinite(contentHeight) || contentHeight < 40) return;
    const nextBounds = this.layoutDockCallout(this.dockCalloutWidth, contentHeight);
    const cur = this.dockCalloutWin.getBounds();
    if (Math.abs(nextBounds.height - cur.height) < 2 && Math.abs(nextBounds.y - cur.y) < 2) return;
    this.dockCalloutHeight = nextBounds.height;
    this.dockCalloutWin.setBounds(nextBounds);
  }

  private setDockCalloutHovered(hovered: boolean): void {
    this.dockCalloutHovered = hovered;
    if (hovered) {
      if (this.dockHideTimer) {
        clearTimeout(this.dockHideTimer);
        this.dockHideTimer = null;
      }
      return;
    }
    if (this.dockHideTimer) clearTimeout(this.dockHideTimer);
    this.dockHideTimer = setTimeout(() => {
      this.dockHideTimer = null;
      if (this.dockCalloutHovered) return;
      // Check if cursor returned to the dock window before closing
      const pt = screen.getCursorScreenPoint();
      const dockB = this.dockWin && !this.dockWin.isDestroyed() ? this.dockWin.getBounds() : null;
      const onDock =
        dockB != null &&
        pt.x >= dockB.x - 4 &&
        pt.x <= dockB.x + dockB.width + 4 &&
        pt.y >= dockB.y - 4 &&
        pt.y <= dockB.y + dockB.height + 4;
      if (onDock) return;

      if (this.dockCalloutWin && !this.dockCalloutWin.isDestroyed()) {
        this.dockCalloutWin.hide();
      }
      if (!this.configStore.get().dockAlwaysVisible) {
        this.dockExpanded = false;
        this.syncEdgeDock(this.configStore.get().presentation === 'edgeDock');
      }
    }, 220);
  }

  private cardPixelSize(size: DeskCard['size']): { width: number; height: number } {
    if (size === 'small') return { width: 178, height: 178 };
    if (size === 'medium') return { width: 352, height: 232 };
    return { width: 352, height: 352 };
  }

  private syncDesktopWidgets(enabled: boolean): void {
    const cfg = this.configStore.get();
    if (!enabled) {
      for (const win of this.widgetWins.values()) {
        if (!win.isDestroyed()) win.destroy();
      }
      this.widgetWins.clear();
      return;
    }

    const cards = cfg.deskCards;
    const validIds = new Set(cards.map((c) => c.id));
    for (const [id, win] of this.widgetWins.entries()) {
      if (!validIds.has(id)) {
        if (!win.isDestroyed()) win.destroy();
        this.widgetWins.delete(id);
      }
    }

    const work = this.getTargetDisplay().workArea;
    for (const card of cards) {
      const { width, height } = this.cardPixelSize(card.size);
      const x = Math.round(work.x + (work.width - width) * Math.min(1, Math.max(0, card.x)));
      const y = Math.round(work.y + (work.height - height) * Math.min(1, Math.max(0, card.y)));
      let win = this.widgetWins.get(card.id);
      if (!win || win.isDestroyed()) {
        win = this.createTransparentWindow({
          width,
          height,
          x,
          y,
          alwaysOnTop: cfg.widgetAlwaysOnTop,
          focusable: true,
        });
        win.loadURL(pageURL(`widget/${encodeURIComponent(card.id)}`));
        this.widgetWins.set(card.id, win);
      } else {
        win.setAlwaysOnTop(cfg.widgetAlwaysOnTop);
        win.setBounds({ x, y, width, height });
      }
    }
  }

  private onDisplaysChanged(): void {
    this.syncSurfaces();
    this.broadcast();
  }

  // MARK: - IPC Handlers

  private registerIPC(): void {
    ipcMain.handle('qb:getState', () => this.snapshot());

    ipcMain.handle('qb:updateConfig', async (_e, patch: Partial<QuotaConfig>) => {
      const prev = this.configStore.get();
      const next = this.configStore.update(patch);

      if (patch.proxy) await applyProxyConfig(next.proxy);
      if (patch.hotkey !== undefined) this.registerHotkey();
      if (patch.launchAtLogin !== undefined) this.applyLaunchAtLogin();
      if (patch.localAPIEnabled !== undefined || patch.localAPIPort !== undefined) {
        this.localAPI.apply(next.localAPIEnabled, next.localAPIPort);
      }
      if (patch.refreshMinutes !== undefined) this.scheduleRefresh();

      if (
        patch.presentation !== undefined ||
        patch.displayId !== undefined ||
        patch.dockEdge !== undefined ||
        patch.dockAlwaysVisible !== undefined ||
        patch.dockPin !== undefined ||
        patch.hiddenProviders !== undefined ||
        patch.enabled !== undefined ||
        patch.islandIconsOnly !== undefined ||
        patch.islandWidePanel !== undefined ||
        patch.widgetEnabled !== undefined ||
        patch.widgetAlwaysOnTop !== undefined ||
        patch.deskCards !== undefined
      ) {
        this.syncSurfaces();
      }

      if (patch.demoMode !== undefined && patch.demoMode !== prev.demoMode) {
        this.phases = {};
        await this.refreshAll(true);
      } else if (patch.enabled) {
        const added = next.enabled.filter((id) => !prev.enabled.includes(id));
        for (const id of added) void this.refreshProvider(id);
      }

      this.broadcast();
      return this.snapshot();
    });

    ipcMain.handle('qb:refreshAll', () => this.refreshAll(true));
    ipcMain.handle('qb:refreshProvider', (_e, id: ProviderID) => this.refreshProvider(id));

    ipcMain.handle('qb:testProvider', async (_e, id: ProviderID) => {
      try {
        const snap = await fetchProviderLive(id, this.configStore, this.isZh);
        this.recordSnapshot(id, snap);
        this.broadcast();
        const winCount = snap.windows.length;
        return {
          ok: true,
          message: t(this.isZh, `Connected (${winCount} quota windows)`, `连接成功（读到 ${winCount} 个额度窗口）`),
        };
      } catch (err: any) {
        return { ok: false, message: err?.message || String(err) };
      }
    });

    ipcMain.handle('qb:setCredential', (_e, id: ProviderID, secret: string, keyAccountId?: string) => {
      this.configStore.setCredential(id, secret, keyAccountId);
      this.broadcast();
    });

    ipcMain.handle('qb:clearCredential', (_e, id: ProviderID, keyAccountId?: string) => {
      this.configStore.clearCredential(id, keyAccountId);
      this.broadcast();
    });

    ipcMain.handle('qb:addKeyAccount', (_e, id: ProviderID, name: string, secret: string) => {
      const cfg = this.configStore.get();
      const accountId = crypto.randomUUID();
      this.configStore.setCredential(id, secret, accountId);
      const masked = secret.length > 8 ? `${secret.slice(0, 4)}…${secret.slice(-4)}` : '••••';
      const existing = cfg.keyAccounts[id] ?? [];
      this.configStore.update({
        keyAccounts: { ...cfg.keyAccounts, [id]: [...existing, { id: accountId, name: name.trim() || 'Key', masked }] },
      });
      this.broadcast();
    });

    ipcMain.handle('qb:removeKeyAccount', (_e, id: ProviderID, accountId: string) => {
      const cfg = this.configStore.get();
      this.configStore.clearCredential(id, accountId);
      const nextList = (cfg.keyAccounts[id] ?? []).filter((k) => k.id !== accountId);
      const nextActive = { ...cfg.activeKeyAccounts };
      if (nextActive[id] === accountId) delete nextActive[id];
      this.configStore.update({
        keyAccounts: { ...cfg.keyAccounts, [id]: nextList },
        activeKeyAccounts: nextActive,
      });
      this.broadcast();
    });

    ipcMain.handle('qb:setActiveKeyAccount', (_e, id: ProviderID, accountId: string | null) => {
      const cfg = this.configStore.get();
      const nextActive = { ...cfg.activeKeyAccounts };
      if (accountId) nextActive[id] = accountId;
      else delete nextActive[id];
      this.configStore.update({ activeKeyAccounts: nextActive });
      void this.refreshProvider(id);
      this.broadcast();
    });

    ipcMain.handle('qb:openSettings', (_e, section?: SettingsSection, provider?: ProviderID) =>
      this.openSettings(section, provider)
    );
    ipcMain.handle('qb:openShareStudio', () => this.openShareStudio());
    ipcMain.handle('qb:closeMenuPanel', () => this.closeMenuPanel());
    ipcMain.handle('qb:openMenuPanel', () => this.openMenuPanel());
    ipcMain.handle('qb:resizeMenuPanel', (_e, height: number) => this.resizeMenuPanel(height));
    ipcMain.handle('qb:setIslandExpanded', (_e, expanded: boolean, h?: number, w?: number) =>
      this.setIslandExpanded(expanded, h, w)
    );
    ipcMain.handle('qb:setDockExpanded', (_e, expanded: boolean) => this.setDockExpanded(expanded));
    ipcMain.handle('qb:showDockCallout', (_e, provider: ProviderID | null, yOffset?: number, detail?: boolean) =>
      this.showDockCallout(provider, yOffset, detail)
    );
    ipcMain.handle('qb:resizeDockCallout', (_e, height: number) => this.resizeDockCallout(height));
    ipcMain.handle('qb:setDockCalloutHovered', (_e, hovered: boolean) => this.setDockCalloutHovered(hovered));
    ipcMain.handle('qb:setIgnoreMouse', (e, ignore: boolean) => {
      const win = BrowserWindow.fromWebContents(e.sender);
      if (!win || win.isDestroyed()) return;
      // Only overlay surfaces may become click-through; never the settings/share/panel windows.
      const overlays = [this.islandWin, this.dockWin, this.dockCalloutWin, ...this.widgetWins.values()];
      if (!overlays.includes(win)) return;
      if (ignore) win.setIgnoreMouseEvents(true, { forward: true });
      else win.setIgnoreMouseEvents(false);
    });

    ipcMain.handle('qb:updateDeskCard', (_e, cardId: string, patch: Partial<DeskCard>) => {
      const cfg = this.configStore.get();
      const deskCards = cfg.deskCards.map((c) => (c.id === cardId ? { ...c, ...patch } : c));
      this.configStore.update({ deskCards });
      this.syncDesktopWidgets(cfg.widgetEnabled);
      this.broadcast();
    });

    ipcMain.handle('qb:addDeskCard', (_e, nearId?: string) => {
      const cfg = this.configStore.get();
      const near = cfg.deskCards.find((c) => c.id === nearId);
      const card: DeskCard = {
        id: `card-${Date.now()}`,
        style: 'gauge',
        size: 'medium',
        provider: null,
        source: null,
        x: near ? Math.max(0.05, near.x - 0.12) : 0.72,
        y: near ? Math.min(0.88, near.y + 0.08) : 0.14,
      };
      this.configStore.update({ deskCards: [...cfg.deskCards, card], widgetEnabled: true });
      this.syncDesktopWidgets(true);
      this.broadcast();
    });

    ipcMain.handle('qb:removeDeskCard', (_e, cardId: string) => {
      const cfg = this.configStore.get();
      const deskCards = cfg.deskCards.filter((c) => c.id !== cardId);
      this.configStore.update({ deskCards });
      this.syncDesktopWidgets(cfg.widgetEnabled);
      this.broadcast();
    });

    ipcMain.handle('qb:moveDeskCard', (_e, cardId: string, dx: number, dy: number) => {
      const win = this.widgetWins.get(cardId);
      if (!win || win.isDestroyed()) return;
      const b = win.getBounds();
      const work = this.getTargetDisplay().workArea;
      const nx = Math.max(work.x, Math.min(b.x + Math.round(dx), work.x + work.width - b.width));
      const ny = Math.max(work.y, Math.min(b.y + Math.round(dy), work.y + work.height - b.height));
      win.setPosition(nx, ny);
      const fx = (nx - work.x) / Math.max(1, work.width - b.width);
      const fy = (ny - work.y) / Math.max(1, work.height - b.height);
      const cfg = this.configStore.get();
      const deskCards = cfg.deskCards.map((c) => (c.id === cardId ? { ...c, x: fx, y: fy } : c));
      this.configStore.update({ deskCards });
    });

    ipcMain.handle('qb:openExternal', (_e, url: string) => {
      if (url.startsWith('https://') || url.startsWith('http://')) {
        void shell.openExternal(url);
      }
    });

    ipcMain.handle('qb:copyImageDataURL', (_e, dataURL: string, text?: string) => {
      try {
        const img = nativeImage.createFromDataURL(dataURL);
        if (text) {
          clipboard.write({ image: img, text });
        } else {
          clipboard.writeImage(img);
        }
        return true;
      } catch {
        return false;
      }
    });

    ipcMain.handle('qb:saveImageDataURL', async (_e, dataURL: string, defaultFilename: string) => {
      const res = await dialog.showSaveDialog({
        defaultPath: defaultFilename,
        filters: [{ name: 'PNG Image', extensions: ['png'] }],
      });
      if (res.canceled || !res.filePath) return false;
      const base64 = dataURL.replace(/^data:image\/png;base64,/, '');
      fs.writeFileSync(res.filePath, Buffer.from(base64, 'base64'));
      return true;
    });

    ipcMain.handle('qb:windowControl', (e, action: 'minimize' | 'maximize' | 'close') => {
      const win = BrowserWindow.fromWebContents(e.sender);
      if (!win || win.isDestroyed()) return;
      if (action === 'minimize') win.minimize();
      else if (action === 'maximize') {
        if (win.isMaximized()) win.unmaximize();
        else win.maximize();
      } else if (action === 'close') {
        win.close();
      }
    });

    ipcMain.handle('qb:quitApp', () => app.quit());
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  const controller = new QuotaBarController();
  app.on('second-instance', () => controller.openMenuPanel());
  app.on('window-all-closed', () => {
    // Keep tray app alive on Windows when settings/share windows close
  });
  app.whenReady().then(() => controller.start());
}
