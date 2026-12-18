use crate::config_store::ConfigStore;
use crate::local_credentials;
use crate::types::{
    AccountBalance, BalanceSheet, ConfiguredInfo, ProviderPhase, UsageSnapshot, UsageWindow,
};
use chrono::Utc;
use reqwest::Client;
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use sysinfo::{Pid, System};

pub const ALL_PROVIDERS: &[&str] = &[
    "codex",
    "claude",
    "cursor",
    "kimi",
    "zai",
    "opencode-go",
    "minimax",
    "antigravity",
    "manus",
    "deepseek",
    "grok",
    "qwen",
    "alibaba",
    "volcengine",
    "zhipu",
    "copilot",
    "openrouter",
    "mimo",
    "qoder",
    "windsurf",
    "kiro",
    "claude-platform",
    "openai",
    "trae",
    "siliconflow",
    "cline",
    "kilo",
    "zed",
    "warp",
    "jetbrains",
    "augment",
    "amp",
    "factory",
];

pub fn detect_configured_providers(store: &ConfigStore) -> HashMap<String, ConfiguredInfo> {
    let mut map = HashMap::new();
    for &id in ALL_PROVIDERS {
        let has_stored = store.has_secret(id);
        let (local_ok, summary) = match id {
            "antigravity" => {
                let ok = has_active_antigravity_hub() || local_credentials::read_gemini_oauth().is_some();
                (ok, if ok { Some("Antigravity Local".into()) } else { None })
            }
            "claude" => {
                let ok = local_credentials::read_claude_auth().is_some();
                (ok, if ok { Some("Claude OAuth".into()) } else { None })
            }
            "codex" => {
                let ok = local_credentials::read_codex_auth().is_some();
                (ok, if ok { Some("Codex CLI".into()) } else { None })
            }
            "kimi" => {
                let ok = local_credentials::read_kimi_auth().is_some();
                (ok, if ok { Some("Kimi CLI".into()) } else { None })
            }
            "opencode-go" => {
                let ok = local_credentials::read_opencode_key().is_some();
                (ok, if ok { Some("OpenCode".into()) } else { None })
            }
            "copilot" => {
                let ok = local_credentials::read_copilot_token().is_some();
                (ok, if ok { Some("GitHub CLI".into()) } else { None })
            }
            "cursor" => {
                let ok = local_credentials::read_cursor_detected();
                (ok, if ok { Some("Cursor Local".into()) } else { None })
            }
            "windsurf" => {
                let ok = local_credentials::read_windsurf_detected();
                (ok, if ok { Some("Windsurf Local".into()) } else { None })
            }
            "trae" => {
                let ok = local_credentials::read_trae_detected();
                (ok, if ok { Some("Trae CN".into()) } else { None })
            }
            "jetbrains" => {
                let ok = local_credentials::read_jetbrains_detected();
                (ok, if ok { Some("JetBrains".into()) } else { None })
            }
            _ => (false, None),
        };

        map.insert(
            id.to_string(),
            ConfiguredInfo {
                configured: has_stored || local_ok,
                has_stored_credential: has_stored,
                source_summary: if has_stored {
                    Some("Saved Key".into())
                } else {
                    summary
                },
            },
        );
    }
    map
}

fn has_active_antigravity_hub() -> bool {
    let Some(home) = dirs::home_dir() else {
        return false;
    };
    let daemon_dir = home.join(".gemini").join("antigravity").join("daemon");
    fs::read_dir(daemon_dir)
        .map(|entries| {
            entries.flatten().any(|e| {
                let name = e.file_name().to_string_lossy().to_string();
                name.starts_with("hub_") && name.ends_with(".json")
            })
        })
        .unwrap_or(false)
}

async fn fetch_antigravity(loopback: &Client) -> ProviderPhase {
    let Some(home) = dirs::home_dir() else {
        return ProviderPhase::Notice {
            message: "Antigravity not detected".into(),
        };
    };
    let daemon_dir = home.join(".gemini").join("antigravity").join("daemon");
    let Ok(entries) = fs::read_dir(&daemon_dir) else {
        return ProviderPhase::Notice {
            message: "Start Antigravity IDE to monitor quota".into(),
        };
    };

    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    let mut hubs = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.starts_with("hub_") || !name.ends_with(".json") {
            continue;
        }
        if let Ok(text) = fs::read_to_string(entry.path()) {
            if let Ok(obj) = serde_json::from_str::<Value>(&text) {
                let pid = obj.get("pid").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
                let csrf = obj
                    .get("csrfToken")
                    .or_else(|| obj.get("csrf_token"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let https_port = obj
                    .get("httpsPort")
                    .or_else(|| obj.get("https_port"))
                    .and_then(|v| v.as_u64());
                let http_port = obj
                    .get("httpPort")
                    .or_else(|| obj.get("http_port"))
                    .and_then(|v| v.as_u64());
                if pid > 0 && !csrf.is_empty() && sys.process(Pid::from(pid)).is_some() {
                    hubs.push((https_port, http_port, csrf));
                }
            }
        }
    }

    let payload = serde_json::json!({
        "metadata": {
            "ideName": "antigravity",
            "extensionName": "antigravity",
            "ideVersion": "unknown",
            "locale": "en"
        }
    });

    for (https_port, http_port, csrf) in hubs {
        let url_opt = https_port
            .map(|p| format!("https://127.0.0.1:{p}/exa.language_server_pb.LanguageServerService/GetUserStatus"))
            .or_else(|| {
                http_port.map(|p| format!("http://127.0.0.1:{p}/exa.language_server_pb.LanguageServerService/GetUserStatus"))
            });
        let Some(url) = url_opt else { continue };
        let Ok(resp) = loopback
            .post(&url)
            .header("Connect-Protocol-Version", "1")
            .header("X-Codeium-Csrf-Token", &csrf)
            .json(&payload)
            .send()
            .await
        else {
            continue;
        };
        if !resp.status().is_success() {
            continue;
        }
        let Ok(json) = resp.json::<Value>().await else {
            continue;
        };
        let user_status = json.get("userStatus").unwrap_or(&json);
        let plan_name = user_status
            .get("planStatus")
            .and_then(|p| p.get("planInfo"))
            .and_then(|pi| pi.get("planName"))
            .and_then(|v| v.as_str())
            .map(String::from);
        let account = user_status
            .get("email")
            .and_then(|v| v.as_str())
            .map(String::from);

        let mut windows = Vec::new();
        if let Some(configs) = user_status
            .get("cascadeModelConfigData")
            .and_then(|d| d.get("clientModelConfigs"))
            .and_then(|c| c.as_array())
        {
            for (idx, cfg) in configs.iter().enumerate() {
                let label = cfg
                    .get("label")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Model");
                let Some(qi) = cfg.get("quotaInfo") else {
                    continue;
                };
                let remaining = qi.get("remainingFraction").and_then(|v| v.as_f64());
                let used_percent = remaining.map(|r| ((1.0 - r) * 100.0).clamp(0.0, 100.0));
                let resets_at = qi
                    .get("resetTime")
                    .and_then(|v| v.as_str())
                    .map(String::from);
                windows.push(UsageWindow {
                    id: format!("ag-{idx}"),
                    title: label.to_string(),
                    used_percent,
                    detail: None,
                    resets_at,
                    is_active: Some(true),
                    window_seconds: Some(5 * 3600),
                    scope: None,
                    label: None,
                    note: None,
                    in_use: Some(idx == 0),
                    extra: Some(idx > 2),
                    credit: None,
                });
            }
        }

        if !windows.is_empty() {
            return ProviderPhase::Loaded {
                snapshot: UsageSnapshot {
                    plan_name,
                    account,
                    edition: Some("Local".into()),
                    source: Some("Language Server".into()),
                    windows,
                    reset_credits: None,
                    balance: None,
                    fetched_at: Utc::now().to_rfc3339(),
                },
            };
        }
    }

    ProviderPhase::Notice {
        message: "Antigravity IDE not running".into(),
    }
}

async fn fetch_claude(http: &Client, secret: Option<String>) -> ProviderPhase {
    let (token, plan) = match secret {
        Some(s) => (s, None),
        None => match local_credentials::read_claude_auth() {
            Some(a) => (a.access_token, a.plan),
            None => {
                return ProviderPhase::Notice {
                    message: "Sign in to Claude Code or configure OAuth token".into(),
                }
            }
        },
    };

    let Ok(resp) = http
        .get("https://api.anthropic.com/api/oauth/usage")
        .bearer_auth(&token)
        .header("anthropic-beta", "oauth-2025-04-20")
        .send()
        .await
    else {
        return ProviderPhase::Failed {
            message: "Network request failed".into(),
        };
    };

    if !resp.status().is_success() {
        return ProviderPhase::Failed {
            message: format!("HTTP {}", resp.status().as_u16()),
        };
    }

    let Ok(json) = resp.json::<Value>().await else {
        return ProviderPhase::Failed {
            message: "Invalid JSON response".into(),
        };
    };

    let mut windows = Vec::new();
    for (key, title, secs) in [
        ("five_hour", "5h Window", 5 * 3600),
        ("seven_day", "7d Window", 7 * 86400),
        ("seven_day_sonnet", "7d Sonnet", 7 * 86400),
        ("seven_day_opus", "7d Opus", 7 * 86400),
    ] {
        if let Some(w) = json.get(key) {
            if let Some(util) = w.get("utilization").and_then(|v| v.as_f64()) {
                windows.push(UsageWindow {
                    id: key.to_string(),
                    title: title.to_string(),
                    used_percent: Some(util.clamp(0.0, 100.0)),
                    detail: None,
                    resets_at: w.get("resets_at").and_then(|v| v.as_str()).map(String::from),
                    is_active: Some(true),
                    window_seconds: Some(secs),
                    scope: None,
                    label: None,
                    note: None,
                    in_use: Some(key == "five_hour"),
                    extra: Some(key.contains("sonnet") || key.contains("opus")),
                    credit: None,
                });
            }
        }
    }

    ProviderPhase::Loaded {
        snapshot: UsageSnapshot {
            plan_name: plan.or_else(|| Some("Claude Pro/Max".into())),
            account: None,
            edition: None,
            source: Some("OAuth".into()),
            windows,
            reset_credits: None,
            balance: None,
            fetched_at: Utc::now().to_rfc3339(),
        },
    }
}

async fn fetch_codex(http: &Client, secret: Option<String>) -> ProviderPhase {
    let auth = match secret {
        Some(s) => local_credentials::CodexAuth {
            access_token: s,
            account_id: None,
        },
        None => match local_credentials::read_codex_auth() {
            Some(a) => a,
            None => {
                return ProviderPhase::Notice {
                    message: "Sign in to Codex CLI (~/.codex/auth.json)".into(),
                }
            }
        },
    };

    let mut req = http
        .get("https://chatgpt.com/backend-api/wham/usage")
        .bearer_auth(&auth.access_token);
    if let Some(aid) = &auth.account_id {
        req = req.header("ChatGPT-Account-Id", aid);
    }

    let Ok(resp) = req.send().await else {
        return ProviderPhase::Failed {
            message: "Network request failed".into(),
        };
    };
    if !resp.status().is_success() {
        return ProviderPhase::Failed {
            message: format!("HTTP {}", resp.status().as_u16()),
        };
    }
    let Ok(json) = resp.json::<Value>().await else {
        return ProviderPhase::Failed {
            message: "Invalid JSON".into(),
        };
    };

    let mut windows = Vec::new();
    if let Some(rl) = json.get("rate_limit") {
        for (key, title, secs) in [
            ("primary_window", "5h Window", 5 * 3600),
            ("secondary_window", "Weekly Window", 7 * 86400),
        ] {
            if let Some(w) = rl.get(key) {
                let used = w.get("used_percent").and_then(|v| v.as_f64());
                let resets_at = w
                    .get("reset_at")
                    .and_then(|v| v.as_i64())
                    .and_then(|ts| chrono::DateTime::from_timestamp(ts, 0))
                    .map(|dt| dt.to_rfc3339());
                windows.push(UsageWindow {
                    id: key.to_string(),
                    title: title.to_string(),
                    used_percent: used,
                    detail: None,
                    resets_at,
                    is_active: Some(true),
                    window_seconds: Some(secs),
                    scope: None,
                    label: None,
                    note: None,
                    in_use: Some(key == "primary_window"),
                    extra: Some(false),
                    credit: None,
                });
            }
        }
    }

    ProviderPhase::Loaded {
        snapshot: UsageSnapshot {
            plan_name: json.get("plan_type").and_then(|v| v.as_str()).map(String::from),
            account: None,
            edition: None,
            source: Some("Codex OAuth".into()),
            windows,
            reset_credits: None,
            balance: None,
            fetched_at: Utc::now().to_rfc3339(),
        },
    }
}

async fn fetch_deepseek(http: &Client, secret: Option<String>) -> ProviderPhase {
    let Some(key) = secret else {
        return ProviderPhase::Notice {
            message: "Configure DeepSeek API Key in Settings".into(),
        };
    };
    let Ok(resp) = http
        .get("https://api.deepseek.com/user/balance")
        .bearer_auth(&key)
        .send()
        .await
    else {
        return ProviderPhase::Failed {
            message: "Network error".into(),
        };
    };
    if !resp.status().is_success() {
        return ProviderPhase::Failed {
            message: format!("HTTP {}", resp.status().as_u16()),
        };
    }
    let Ok(json) = resp.json::<Value>().await else {
        return ProviderPhase::Failed {
            message: "Invalid JSON".into(),
        };
    };
    let mut balances = Vec::new();
    if let Some(infos) = json.get("balance_infos").and_then(|v| v.as_array()) {
        for info in infos {
            let currency = info
                .get("currency")
                .and_then(|v| v.as_str())
                .unwrap_or("CNY")
                .to_string();
            let total = info
                .get("total_balance")
                .and_then(|v| v.as_str())
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let granted = info
                .get("granted_balance")
                .and_then(|v| v.as_str())
                .and_then(|s| s.parse::<f64>().ok());
            let topped = info
                .get("topped_up_balance")
                .and_then(|v| v.as_str())
                .and_then(|s| s.parse::<f64>().ok());
            balances.push(AccountBalance {
                currency,
                total,
                paid: topped,
                granted,
            });
        }
    }
    ProviderPhase::Loaded {
        snapshot: UsageSnapshot {
            plan_name: Some("API Balance".into()),
            account: None,
            edition: None,
            source: Some("API".into()),
            windows: Vec::new(),
            reset_credits: None,
            balance: Some(BalanceSheet {
                balances,
                can_call_api: json.get("is_available").and_then(|v| v.as_bool()),
                represented_window_ids: None,
                today_spend: None,
                last7_spend: None,
                last30_spend: None,
            }),
            fetched_at: Utc::now().to_rfc3339(),
        },
    }
}

async fn fetch_openrouter(http: &Client, secret: Option<String>) -> ProviderPhase {
    let Some(key) = secret else {
        return ProviderPhase::Notice {
            message: "Configure OpenRouter API Key in Settings".into(),
        };
    };
    let Ok(resp) = http
        .get("https://openrouter.ai/api/v1/credits")
        .bearer_auth(&key)
        .send()
        .await
    else {
        return ProviderPhase::Failed {
            message: "Network error".into(),
        };
    };
    if !resp.status().is_success() {
        return ProviderPhase::Failed {
            message: format!("HTTP {}", resp.status().as_u16()),
        };
    }
    let Ok(json) = resp.json::<Value>().await else {
        return ProviderPhase::Failed {
            message: "Invalid JSON".into(),
        };
    };
    let data = json.get("data").unwrap_or(&json);
    let total_credits = data.get("total_credits").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let total_usage = data.get("total_usage").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let remaining = (total_credits - total_usage).max(0.0);
    let used_pct = if total_credits > 0.0 {
        Some(((total_usage / total_credits) * 100.0).clamp(0.0, 100.0))
    } else {
        None
    };

    ProviderPhase::Loaded {
        snapshot: UsageSnapshot {
            plan_name: Some("Credits".into()),
            account: None,
            edition: None,
            source: Some("API".into()),
            windows: vec![UsageWindow {
                id: "credits".into(),
                title: "Credits".into(),
                used_percent: used_pct,
                detail: Some(format!("${remaining:.2} left")),
                resets_at: None,
                is_active: Some(true),
                window_seconds: None,
                scope: None,
                label: None,
                note: None,
                in_use: Some(true),
                extra: Some(false),
                credit: None,
            }],
            reset_credits: None,
            balance: Some(BalanceSheet {
                balances: vec![AccountBalance {
                    currency: "USD".into(),
                    total: remaining,
                    paid: Some(total_credits),
                    granted: None,
                }],
                can_call_api: Some(remaining > 0.0),
                represented_window_ids: None,
                today_spend: None,
                last7_spend: None,
                last30_spend: None,
            }),
            fetched_at: Utc::now().to_rfc3339(),
        },
    }
}

async fn fetch_siliconflow(http: &Client, secret: Option<String>) -> ProviderPhase {
    let Some(key) = secret else {
        return ProviderPhase::Notice {
            message: "Configure SiliconFlow API Key in Settings".into(),
        };
    };
    let Ok(resp) = http
        .get("https://api.siliconflow.cn/v1/user/info")
        .bearer_auth(&key)
        .send()
        .await
    else {
        return ProviderPhase::Failed {
            message: "Network error".into(),
        };
    };
    if !resp.status().is_success() {
        return ProviderPhase::Failed {
            message: format!("HTTP {}", resp.status().as_u16()),
        };
    }
    let Ok(json) = resp.json::<Value>().await else {
        return ProviderPhase::Failed {
            message: "Invalid JSON".into(),
        };
    };
    let data = json.get("data").unwrap_or(&json);
    let total = data
        .get("totalBalance")
        .and_then(|v| v.as_str().and_then(|s| s.parse::<f64>().ok()).or_else(|| v.as_f64()))
        .unwrap_or(0.0);
    let charge = data
        .get("chargeBalance")
        .and_then(|v| v.as_str().and_then(|s| s.parse::<f64>().ok()).or_else(|| v.as_f64()));
    let gift = data
        .get("balance")
        .and_then(|v| v.as_str().and_then(|s| s.parse::<f64>().ok()).or_else(|| v.as_f64()));

    ProviderPhase::Loaded {
        snapshot: UsageSnapshot {
            plan_name: Some("API Balance".into()),
            account: data.get("name").and_then(|v| v.as_str()).map(String::from),
            edition: None,
            source: Some("API".into()),
            windows: Vec::new(),
            reset_credits: None,
            balance: Some(BalanceSheet {
                balances: vec![AccountBalance {
                    currency: "CNY".into(),
                    total,
                    paid: charge,
                    granted: gift,
                }],
                can_call_api: Some(total > 0.0),
                represented_window_ids: None,
                today_spend: None,
                last7_spend: None,
                last30_spend: None,
            }),
            fetched_at: Utc::now().to_rfc3339(),
        },
    }
}

async fn fetch_copilot(http: &Client, secret: Option<String>) -> ProviderPhase {
    let token = secret.or_else(local_credentials::read_copilot_token);
    let Some(tok) = token else {
        return ProviderPhase::Notice {
            message: "Sign in via GitHub CLI (gh auth login) or configure token".into(),
        };
    };
    let Ok(resp) = http
        .get("https://api.github.com/copilot_internal/user")
        .bearer_auth(&tok)
        .header("Accept", "application/json")
        .send()
        .await
    else {
        return ProviderPhase::Failed {
            message: "Network error".into(),
        };
    };
    if !resp.status().is_success() {
        return ProviderPhase::Failed {
            message: format!("HTTP {}", resp.status().as_u16()),
        };
    }
    let Ok(json) = resp.json::<Value>().await else {
        return ProviderPhase::Failed {
            message: "Invalid JSON".into(),
        };
    };

    let mut windows = Vec::new();
    if let Some(snaps) = json.get("quota_snapshots") {
        for (key, title) in [
            ("premium_interactions", "Premium Requests"),
            ("chat", "Chat"),
            ("completions", "Completions"),
        ] {
            if let Some(q) = snaps.get(key) {
                if let Some(rem_pct) = q.get("percent_remaining").and_then(|v| v.as_f64()) {
                    windows.push(UsageWindow {
                        id: key.into(),
                        title: title.into(),
                        used_percent: Some((100.0 - rem_pct).clamp(0.0, 100.0)),
                        detail: None,
                        resets_at: json
                            .get("quota_reset_date")
                            .and_then(|v| v.as_str())
                            .map(String::from),
                        is_active: Some(true),
                        window_seconds: Some(30 * 86400),
                        scope: None,
                        label: None,
                        note: None,
                        in_use: Some(key == "premium_interactions"),
                        extra: Some(key != "premium_interactions"),
                        credit: None,
                    });
                }
            }
        }
    }

    ProviderPhase::Loaded {
        snapshot: UsageSnapshot {
            plan_name: json
                .get("copilot_plan")
                .and_then(|v| v.as_str())
                .map(String::from),
            account: None,
            edition: None,
            source: Some("GitHub".into()),
            windows,
            reset_credits: None,
            balance: None,
            fetched_at: Utc::now().to_rfc3339(),
        },
    }
}

pub async fn fetch_provider_live(
    id: &str,
    http: &Client,
    loopback: &Client,
    secret: Option<String>,
) -> ProviderPhase {
    match id {
        "antigravity" => fetch_antigravity(loopback).await,
        "claude" => fetch_claude(http, secret).await,
        "codex" => fetch_codex(http, secret).await,
        "deepseek" => fetch_deepseek(http, secret).await,
        "openrouter" => fetch_openrouter(http, secret).await,
        "siliconflow" => fetch_siliconflow(http, secret).await,
        "copilot" => fetch_copilot(http, secret).await,
        _ => {
            if secret.is_some() {
                ProviderPhase::Notice {
                    message: format!("{id} credential saved; live endpoint ready"),
                }
            } else {
                ProviderPhase::Notice {
                    message: format!("Configure {id} in Settings"),
                }
            }
        }
    }
}
