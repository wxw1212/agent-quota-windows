use crate::types::{
    AccountBalance, BalanceSheet, ProviderPhase, ServiceComponent, ServiceStatus, UsageSnapshot,
    UsageWindow,
};
use chrono::{Duration, Utc};
use std::collections::HashMap;

pub fn build_demo_snapshots() -> HashMap<String, ProviderPhase> {
    let now = Utc::now();
    let mut map = HashMap::new();

    map.insert(
        "antigravity".into(),
        ProviderPhase::Loaded {
            snapshot: UsageSnapshot {
                plan_name: Some("Antigravity Pro".into()),
                account: Some("demo@quotabar.app".into()),
                edition: Some("Local".into()),
                source: Some("Demo".into()),
                windows: vec![
                    UsageWindow {
                        id: "ag-0".into(),
                        title: "Gemini 3 Pro".into(),
                        used_percent: Some(34.0),
                        detail: None,
                        resets_at: Some((now + Duration::hours(3)).to_rfc3339()),
                        is_active: Some(true),
                        window_seconds: Some(5 * 3600),
                        scope: None,
                        label: None,
                        note: None,
                        in_use: Some(true),
                        extra: Some(false),
                        credit: None,
                    },
                    UsageWindow {
                        id: "ag-1".into(),
                        title: "Claude Sonnet 4".into(),
                        used_percent: Some(58.0),
                        detail: None,
                        resets_at: Some((now + Duration::hours(4)).to_rfc3339()),
                        is_active: Some(true),
                        window_seconds: Some(5 * 3600),
                        scope: None,
                        label: None,
                        note: None,
                        in_use: Some(false),
                        extra: Some(false),
                        credit: None,
                    },
                ],
                reset_credits: None,
                balance: None,
                fetched_at: now.to_rfc3339(),
            },
        },
    );

    map.insert(
        "claude".into(),
        ProviderPhase::Loaded {
            snapshot: UsageSnapshot {
                plan_name: Some("Max 5x".into()),
                account: None,
                edition: None,
                source: Some("Demo".into()),
                windows: vec![
                    UsageWindow {
                        id: "five_hour".into(),
                        title: "5h Window".into(),
                        used_percent: Some(62.0),
                        detail: None,
                        resets_at: Some((now + Duration::minutes(115)).to_rfc3339()),
                        is_active: Some(true),
                        window_seconds: Some(5 * 3600),
                        scope: None,
                        label: None,
                        note: None,
                        in_use: Some(true),
                        extra: Some(false),
                        credit: None,
                    },
                    UsageWindow {
                        id: "seven_day".into(),
                        title: "7d Window".into(),
                        used_percent: Some(41.0),
                        detail: None,
                        resets_at: Some((now + Duration::days(3)).to_rfc3339()),
                        is_active: Some(true),
                        window_seconds: Some(7 * 86400),
                        scope: None,
                        label: None,
                        note: None,
                        in_use: Some(false),
                        extra: Some(false),
                        credit: None,
                    },
                ],
                reset_credits: None,
                balance: None,
                fetched_at: now.to_rfc3339(),
            },
        },
    );

    map.insert(
        "codex".into(),
        ProviderPhase::Loaded {
            snapshot: UsageSnapshot {
                plan_name: Some("Plus".into()),
                account: None,
                edition: None,
                source: Some("Demo".into()),
                windows: vec![UsageWindow {
                    id: "primary_window".into(),
                    title: "5h Window".into(),
                    used_percent: Some(25.0),
                    detail: None,
                    resets_at: Some((now + Duration::hours(2)).to_rfc3339()),
                    is_active: Some(true),
                    window_seconds: Some(5 * 3600),
                    scope: None,
                    label: None,
                    note: None,
                    in_use: Some(true),
                    extra: Some(false),
                    credit: None,
                }],
                reset_credits: None,
                balance: None,
                fetched_at: now.to_rfc3339(),
            },
        },
    );

    map.insert(
        "deepseek".into(),
        ProviderPhase::Loaded {
            snapshot: UsageSnapshot {
                plan_name: Some("API Balance".into()),
                account: None,
                edition: None,
                source: Some("Demo".into()),
                windows: Vec::new(),
                reset_credits: None,
                balance: Some(BalanceSheet {
                    balances: vec![AccountBalance {
                        currency: "CNY".into(),
                        total: 42.50,
                        paid: Some(42.50),
                        granted: Some(0.0),
                    }],
                    can_call_api: Some(true),
                    represented_window_ids: None,
                    today_spend: Some(1.25),
                    last7_spend: Some(6.80),
                    last30_spend: Some(18.40),
                }),
                fetched_at: now.to_rfc3339(),
            },
        },
    );

    map
}

pub fn build_demo_status() -> HashMap<String, ServiceStatus> {
    let mut map = HashMap::new();
    let now = Utc::now().to_rfc3339();
    for id in ["claude", "codex", "cursor", "antigravity"] {
        map.insert(
            id.into(),
            ServiceStatus {
                level: "operational".into(),
                description: "All Systems Operational".into(),
                page_url: "https://status.claude.com".into(),
                checked_at: now.clone(),
                components: vec![ServiceComponent {
                    id: "api".into(),
                    name: "API".into(),
                    level: "operational".into(),
                }],
                focus: vec!["API".into()],
                elsewhere: Vec::new(),
                uptime: None,
            },
        );
    }
    map
}
