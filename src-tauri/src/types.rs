use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum CostSource {
    ClaudeCode,
    #[serde(rename = "codexCLI")]
    CodexCLI,
    OpenCode,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreditAmount {
    pub amount: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expiring: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageWindow {
    pub id: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub used_percent: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resets_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_active: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub window_seconds: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scope: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub in_use: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extra: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub credit: Option<CreditAmount>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResetCredit {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub granted_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResetCredits {
    pub available: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub applicable: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_earned: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub credits: Option<Vec<ResetCredit>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountBalance {
    pub currency: String,
    pub total: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub paid: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub granted: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BalanceSheet {
    pub balances: Vec<AccountBalance>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub can_call_api: Option<bool>,
    #[serde(rename = "representedWindowIDs", skip_serializing_if = "Option::is_none")]
    pub represented_window_ids: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub today_spend: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last7_spend: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last30_spend: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageSnapshot {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plan_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub account: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub edition: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    pub windows: Vec<UsageWindow>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reset_credits: Option<ResetCredits>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub balance: Option<BalanceSheet>,
    pub fetched_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ProviderPhase {
    Loading,
    Loaded { snapshot: UsageSnapshot },
    Stale { snapshot: UsageSnapshot, error: String },
    Failed { message: String },
    Notice { message: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceComponent {
    pub id: String,
    pub name: String,
    pub level: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UptimeDay {
    pub date: String,
    pub level: String,
    pub events: Vec<String>,
    pub downtime_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceStatus {
    pub level: String,
    pub description: String,
    #[serde(rename = "pageURL")]
    pub page_url: String,
    pub checked_at: String,
    pub components: Vec<ServiceComponent>,
    pub focus: Vec<String>,
    pub elsewhere: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub uptime: Option<Vec<UptimeDay>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelSpend {
    pub model: String,
    pub source: CostSource,
    pub usd: f64,
    pub tokens: u64,
    pub billable_tokens: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SpendBreakdown {
    pub usd: f64,
    pub tokens: u64,
    pub billable_tokens: u64,
    pub by_source: HashMap<CostSource, f64>,
    pub tokens_by_source: HashMap<CostSource, u64>,
    pub billable_by_source: HashMap<CostSource, u64>,
    pub models: Vec<ModelSpend>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyModelEntry {
    pub tokens: u64,
    pub usd: f64,
    pub source: CostSource,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyCost {
    pub day: String,
    pub usd: f64,
    pub tokens: u64,
    pub billable_tokens: u64,
    pub by_source: HashMap<CostSource, u64>,
    pub usd_by_source: HashMap<CostSource, f64>,
    pub by_model: HashMap<String, DailyModelEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CostSummary {
    #[serde(rename = "todayUSD")]
    pub today_usd: f64,
    pub today_tokens: u64,
    #[serde(rename = "windowUSD")]
    pub window_usd: f64,
    pub window_tokens: u64,
    pub window_days: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub top_model: Option<String>,
    pub deduplicated: u64,
    pub daily: Vec<DailyCost>,
    pub periods: HashMap<String, SpendBreakdown>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scanned_at: Option<String>,
}

impl Default for CostSummary {
    fn default() -> Self {
        let mut periods = HashMap::new();
        periods.insert("today".to_string(), SpendBreakdown::default());
        periods.insert("yesterday".to_string(), SpendBreakdown::default());
        periods.insert("window".to_string(), SpendBreakdown::default());
        Self {
            today_usd: 0.0,
            today_tokens: 0,
            window_usd: 0.0,
            window_tokens: 0,
            window_days: 30,
            top_model: None,
            deduplicated: 0,
            daily: Vec::new(),
            periods,
            scanned_at: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeskCard {
    pub id: String,
    pub style: String,
    pub size: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<CostSource>,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyAccount {
    pub id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub masked: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertSettings {
    pub notifications_enabled: bool,
    pub warning_threshold: f64,
    pub critical_threshold: f64,
    pub almost_out: bool,
    pub cutting_close: bool,
    pub will_run_out: bool,
    pub reset_effects: bool,
    pub reset_notify: String,
}

impl Default for AlertSettings {
    fn default() -> Self {
        Self {
            notifications_enabled: true,
            warning_threshold: 80.0,
            critical_threshold: 95.0,
            almost_out: false,
            cutting_close: false,
            will_run_out: false,
            reset_effects: true,
            reset_notify: "afterHeavyUse".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyConfig {
    pub mode: String,
    pub url: String,
}

impl Default for ProxyConfig {
    fn default() -> Self {
        Self {
            mode: "system".to_string(),
            url: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct QuotaConfig {
    pub language: String,
    pub theme: String,
    pub enabled: Vec<String>,
    pub selected: Option<String>,
    pub refresh_minutes: u64,
    pub launch_at_login: bool,
    pub demo_mode: bool,

    pub icon_mode: String,
    pub icon_style: String,
    pub meter_mode: String,
    pub meter_style: String,
    pub urgency_style: String,
    pub panel_density: String,
    pub panel_translucent: bool,
    pub show_spend_card: bool,
    pub spend_metric: String,
    pub token_counting: String,
    pub currency: String,
    pub reset_time_format: String,
    pub clock_style: String,
    pub always_show_pace: bool,
    pub reduce_motion: bool,
    pub privacy_masked: bool,

    pub presentation: String,
    pub display_id: Option<i64>,
    pub island_glow: bool,
    pub island_sweep_always: bool,
    pub island_auto_peek: bool,
    pub island_opens_on_hover: bool,
    pub island_icons_only: bool,
    pub island_wide_panel: bool,
    pub island_chart: String,
    pub island_pin: Option<String>,
    pub dock_edge: String,
    pub dock_always_visible: bool,
    pub dock_pin: Option<String>,
    pub widget_enabled: bool,
    pub widget_always_on_top: bool,
    pub widget_sorts_by_urgency: bool,
    pub desk_cards: Vec<DeskCard>,

    pub expanded_cards: Vec<String>,
    pub hidden_providers: HashMap<String, Vec<String>>,
    pub headline_windows: HashMap<String, String>,
    pub place_windows: HashMap<String, HashMap<String, String>>,
    pub welcome_dismissed: bool,
    pub key_accounts: HashMap<String, Vec<KeyAccount>>,
    pub active_key_accounts: HashMap<String, String>,

    pub alerts: AlertSettings,

    pub hotkey: String,
    #[serde(rename = "localAPIEnabled")]
    pub local_api_enabled: bool,
    #[serde(rename = "localAPIPort")]
    pub local_api_port: u16,
    pub proxy: ProxyConfig,
    pub share_signature: String,
    pub share_shows_signature: bool,
}

impl Default for QuotaConfig {
    fn default() -> Self {
        Self {
            language: "system".to_string(),
            theme: "system".to_string(),
            enabled: vec![
                "antigravity".into(),
                "claude".into(),
                "codex".into(),
                "cursor".into(),
                "deepseek".into(),
            ],
            selected: Some("antigravity".into()),
            refresh_minutes: 5,
            launch_at_login: false,
            demo_mode: false,

            icon_mode: "meter".into(),
            icon_style: "dual".into(),
            meter_mode: "remaining".into(),
            meter_style: "stepped".into(),
            urgency_style: "bar".into(),
            panel_density: "regular".into(),
            panel_translucent: false,
            show_spend_card: true,
            spend_metric: "cost".into(),
            token_counting: "all".into(),
            currency: "USD".into(),
            reset_time_format: "countdown".into(),
            clock_style: "automatic".into(),
            always_show_pace: false,
            reduce_motion: false,
            privacy_masked: false,

            presentation: "menuBar".into(),
            display_id: None,
            island_glow: true,
            island_sweep_always: false,
            island_auto_peek: true,
            island_opens_on_hover: true,
            island_icons_only: true,
            island_wide_panel: false,
            island_chart: "stepped".into(),
            island_pin: None,
            dock_edge: "right".into(),
            dock_always_visible: false,
            dock_pin: None,
            widget_enabled: false,
            widget_always_on_top: false,
            widget_sorts_by_urgency: false,
            desk_cards: vec![
                DeskCard {
                    id: "card-focus-1".into(),
                    style: "focus".into(),
                    size: "medium".into(),
                    provider: None,
                    source: None,
                    x: 0.94,
                    y: 0.08,
                },
                DeskCard {
                    id: "card-trend-1".into(),
                    style: "trend".into(),
                    size: "medium".into(),
                    provider: None,
                    source: None,
                    x: 0.94,
                    y: 0.44,
                },
            ],

            expanded_cards: Vec::new(),
            hidden_providers: HashMap::new(),
            headline_windows: HashMap::new(),
            place_windows: HashMap::new(),
            welcome_dismissed: false,
            key_accounts: HashMap::new(),
            active_key_accounts: HashMap::new(),

            alerts: AlertSettings::default(),

            hotkey: "CommandOrControl+Alt+Q".into(),
            local_api_enabled: false,
            local_api_port: 6736,
            proxy: ProxyConfig::default(),
            share_signature: String::new(),
            share_shows_signature: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfo {
    pub id: i64,
    pub label: String,
    pub primary: bool,
    pub bounds: Rect,
    pub work_area: Rect,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResetFlash {
    pub provider: String,
    pub window_id: String,
    pub at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfiguredInfo {
    pub configured: bool,
    pub has_stored_credential: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_summary: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStateSnapshot {
    pub version: String,
    pub platform: String,
    pub system_locale: String,
    pub system_dark: bool,
    pub config: QuotaConfig,
    pub phases: HashMap<String, ProviderPhase>,
    pub service_status: HashMap<String, ServiceStatus>,
    pub history: HashMap<String, Vec<f64>>,
    pub cost: CostSummary,
    pub logs_ready: bool,
    pub is_force_refreshing: bool,
    pub loading_providers: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_refresh_at: Option<String>,
    pub next_refresh_at: String,
    pub currency_rates: HashMap<String, f64>,
    pub configured_map: HashMap<String, ConfiguredInfo>,
    pub displays: Vec<DisplayInfo>,
    pub recent_resets: Vec<ResetFlash>,
    pub tick: u64,
}
