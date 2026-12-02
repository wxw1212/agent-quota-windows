// Complete shared domain types faithfully mirrored from QuotaBar (QuotaModel + QuotaCore)

export type AppLanguage = 'system' | 'en' | 'zh';
export type ThemePreference = 'system' | 'light' | 'dark';

export type Presentation = 'menuBar' | 'island' | 'edgeDock';

export type MenuBarIconMode = 'meter' | 'text' | 'logo' | 'hidden';

export type MenuBarStyle =
  | 'bar'
  | 'ring'
  | 'columns'
  | 'percent'
  | 'dual'
  | 'dualBar'
  | 'segments'
  | 'grid'
  | 'battery'
  | 'gauge'
  | 'ticks';

export type MeterMode = 'remaining' | 'used';
export type MeterStyle = 'continuous' | 'stepped';
export type UrgencyStyle = 'bar' | 'figure' | 'pace';
export type ResetTimeFormat = 'countdown' | 'exact';
export type ClockStyle = 'automatic' | 'twelveHour' | 'twentyFourHour';
export type TokenCounting = 'all' | 'billable';
export type PanelDensity = 'regular' | 'compact';
export type SpendMetric = 'cost' | 'tokens' | 'costPerMillion';
export type SpendPeriod = 'today' | 'yesterday' | 'window';
export type IslandChartStyle = 'bar' | 'ring' | 'stepped' | 'numeric';
export type IslandPage = 'quota' | 'usage' | 'overview';
export type DockEdge = 'right' | 'left';
export type DisplaySurface = 'panel' | 'dock' | 'island' | 'desktop';
export type FigurePlace = 'card' | 'island' | 'dock';
export type WidgetDensity = 'compact' | 'standard' | 'detailed';
export type DeskCardStyle = 'focus' | 'gauge' | 'trend' | 'daily' | 'grid' | 'ranking' | 'classic';
export type DeskCardSize = 'small' | 'medium' | 'large';
export type AlertLevel = 'none' | 'warning' | 'critical';
export type PaceVerdict = 'relaxed' | 'onTrack' | 'tight' | 'over' | 'spent';
export type ResetNotifyMode = 'off' | 'afterHeavyUse' | 'always';
export type ServiceStatusLevel = 'operational' | 'minor' | 'major' | 'critical' | 'maintenance';
export type CostSource = 'claudeCode' | 'codexCLI' | 'openCode';

export type ProviderID =
  | 'codex'
  | 'claude'
  | 'cursor'
  | 'kimi'
  | 'zai'
  | 'opencode-go'
  | 'minimax'
  | 'antigravity'
  | 'manus'
  | 'deepseek'
  | 'grok'
  | 'qwen'
  | 'alibaba'
  | 'volcengine'
  | 'zhipu'
  | 'copilot'
  | 'openrouter'
  | 'mimo'
  | 'qoder'
  | 'windsurf'
  | 'kiro'
  | 'claude-platform'
  | 'openai'
  | 'trae'
  | 'siliconflow'
  | 'cline'
  | 'kilo'
  | 'zed'
  | 'warp'
  | 'jetbrains'
  | 'augment'
  | 'amp'
  | 'factory';

export interface CreditAmount {
  amount: string;
  caption?: string;
  expiresAt?: string; // ISO string
  expiring?: string;
}

export interface UsageWindow {
  id: string;
  title: string;
  usedPercent?: number; // 0...100
  detail?: string;
  resetsAt?: string; // ISO string
  isActive?: boolean;
  windowSeconds?: number;
  scope?: string;
  label?: string;
  note?: string;
  inUse?: boolean;
  extra?: boolean;
  credit?: CreditAmount;
}

export interface ResetCredit {
  id?: string;
  title?: string;
  grantedAt?: string;
  expiresAt?: string;
}

export interface ResetCredits {
  available: number;
  applicable?: number;
  totalEarned?: number;
  credits?: ResetCredit[];
}

export interface AccountBalance {
  currency: string;
  total: number;
  paid?: number;
  granted?: number;
}

export interface BalanceSheet {
  balances: AccountBalance[];
  canCallAPI?: boolean;
  representedWindowIDs?: string[];
  todaySpend?: number;
  last7Spend?: number;
  last30Spend?: number;
}

export interface UsageSnapshot {
  planName?: string;
  account?: string;
  edition?: string;
  source?: string;
  windows: UsageWindow[];
  resetCredits?: ResetCredits;
  balance?: BalanceSheet;
  fetchedAt: string; // ISO string
}

export type ProviderPhase =
  | { kind: 'loading' }
  | { kind: 'loaded'; snapshot: UsageSnapshot }
  | { kind: 'stale'; snapshot: UsageSnapshot; error: string }
  | { kind: 'failed'; message: string }
  | { kind: 'notice'; message: string };

export interface ServiceComponent {
  id: string;
  name: string;
  level: ServiceStatusLevel;
}

export interface UptimeDay {
  date: string; // YYYY-MM-DD
  level: ServiceStatusLevel;
  events: string[];
  downtimeSeconds: number;
}

export interface ServiceStatus {
  level: ServiceStatusLevel;
  description: string;
  pageURL: string;
  checkedAt: string;
  components: ServiceComponent[];
  focus: string[];
  elsewhere: string[];
  uptime?: UptimeDay[];
}

export interface ModelSpend {
  model: string;
  source: CostSource;
  usd: number;
  tokens: number;
  billableTokens: number;
}

export interface SpendBreakdown {
  usd: number;
  tokens: number;
  billableTokens: number;
  bySource: Partial<Record<CostSource, number>>;
  tokensBySource: Partial<Record<CostSource, number>>;
  billableBySource: Partial<Record<CostSource, number>>;
  models: ModelSpend[];
}

export interface DailyCost {
  day: string; // YYYY-MM-DD
  usd: number;
  tokens: number;
  billableTokens: number;
  bySource: Partial<Record<CostSource, number>>;
  usdBySource: Partial<Record<CostSource, number>>;
  byModel: Record<string, { tokens: number; usd: number; source: CostSource }>;
}

export interface CostSummary {
  todayUSD: number;
  todayTokens: number;
  windowUSD: number;
  windowTokens: number;
  windowDays: number;
  topModel?: string;
  deduplicated: number;
  daily: DailyCost[]; // up to 365 days for heatmap + 30d trends
  periods: Record<SpendPeriod, SpendBreakdown>;
  scannedAt?: string;
}

export interface DeskCard {
  id: string;
  style: DeskCardStyle;
  size: DeskCardSize;
  provider?: ProviderID | null;
  source?: CostSource | null;
  x: number; // 0..1 fraction of screen work area
  y: number; // 0..1
}

export interface KeyAccount {
  id: string;
  name: string;
  masked?: string;
}

export interface AlertSettings {
  notificationsEnabled: boolean;
  warningThreshold: number; // default 80
  criticalThreshold: number; // default 95
  almostOut: boolean;
  cuttingClose: boolean;
  willRunOut: boolean;
  resetEffects: boolean;
  resetNotify: ResetNotifyMode;
}

export interface ProxyConfig {
  mode: 'system' | 'custom' | 'none';
  url: string;
}

export interface QuotaConfig {
  language: AppLanguage;
  theme: ThemePreference;
  enabled: ProviderID[];
  selected?: ProviderID | null;
  refreshMinutes: number; // 5 | 15 | 30
  launchAtLogin: boolean;
  demoMode: boolean;

  // Appearance
  iconMode: MenuBarIconMode;
  iconStyle: MenuBarStyle;
  meterMode: MeterMode;
  meterStyle: MeterStyle;
  urgencyStyle: UrgencyStyle;
  panelDensity: PanelDensity;
  panelTranslucent: boolean;
  showSpendCard: boolean;
  spendMetric: SpendMetric;
  tokenCounting: TokenCounting;
  currency: string;
  resetTimeFormat: ResetTimeFormat;
  clockStyle: ClockStyle;
  alwaysShowPace: boolean;
  reduceMotion: boolean;
  privacyMasked: boolean;

  // Presentation
  presentation: Presentation;
  displayId?: number | null;
  islandGlow: boolean;
  islandSweepAlways: boolean;
  islandAutoPeek: boolean;
  islandOpensOnHover: boolean;
  islandIconsOnly: boolean;
  islandWidePanel: boolean;
  islandChart: IslandChartStyle;
  islandPin?: ProviderID | null;
  dockEdge: DockEdge;
  dockAlwaysVisible: boolean;
  dockPin?: ProviderID | null;
  widgetEnabled: boolean;
  widgetAlwaysOnTop: boolean;
  widgetSortsByUrgency: boolean;
  deskCards: DeskCard[];

  // Per-surface & per-provider customization
  expandedCards: ProviderID[];
  hiddenProviders: Partial<Record<DisplaySurface, ProviderID[]>>;
  headlineWindows: Partial<Record<ProviderID, string>>;
  placeWindows: Partial<Record<FigurePlace, Partial<Record<ProviderID, string>>>>;
  welcomeDismissed: boolean;
  keyAccounts: Partial<Record<ProviderID, KeyAccount[]>>;
  activeKeyAccounts: Partial<Record<ProviderID, string>>;

  // Alerts
  alerts: AlertSettings;

  // System & Integrations
  hotkey: string; // e.g. "CommandOrControl+Alt+Q"
  localAPIEnabled: boolean;
  localAPIPort: number;
  proxy: ProxyConfig;
  shareSignature: string;
  shareShowsSignature: boolean;
}

export interface DisplayInfo {
  id: number;
  label: string;
  primary: boolean;
  bounds: { x: number; y: number; width: number; height: number };
  workArea: { x: number; y: number; width: number; height: number };
}

export interface ResetFlash {
  provider: ProviderID;
  windowId: string;
  at: number;
}

export interface AppStateSnapshot {
  version: string;
  platform: string;
  systemLocale: string;
  systemDark: boolean;
  config: QuotaConfig;
  phases: Partial<Record<ProviderID, ProviderPhase>>;
  serviceStatus: Partial<Record<ProviderID, ServiceStatus>>;
  history: Partial<Record<ProviderID, number[]>>;
  cost: CostSummary;
  logsReady: boolean;
  isForceRefreshing: boolean;
  loadingProviders: ProviderID[];
  lastRefreshAt?: string;
  nextRefreshAt: string;
  currencyRates: Record<string, number>;
  configuredMap: Partial<Record<ProviderID, { configured: boolean; hasStoredCredential: boolean; sourceSummary?: string }>>;
  displays: DisplayInfo[];
  recentResets: ResetFlash[];
  tick: number;
}
