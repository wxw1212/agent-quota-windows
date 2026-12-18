use crate::types::{ServiceComponent, ServiceStatus};
use chrono::Utc;
use reqwest::Client;
use serde_json::Value;
use std::collections::HashMap;

struct StatusEndpoint {
    id: &'static str,
    summary_url: &'static str,
    page_url: &'static str,
}

const STATUS_ENDPOINTS: &[StatusEndpoint] = &[
    StatusEndpoint {
        id: "claude",
        summary_url: "https://status.claude.com/api/v2/summary.json",
        page_url: "https://status.claude.com",
    },
    StatusEndpoint {
        id: "claude-platform",
        summary_url: "https://status.claude.com/api/v2/summary.json",
        page_url: "https://status.claude.com",
    },
    StatusEndpoint {
        id: "codex",
        summary_url: "https://status.openai.com/api/v2/summary.json",
        page_url: "https://status.openai.com",
    },
    StatusEndpoint {
        id: "openai",
        summary_url: "https://status.openai.com/api/v2/summary.json",
        page_url: "https://status.openai.com",
    },
    StatusEndpoint {
        id: "cursor",
        summary_url: "https://status.cursor.com/api/v2/summary.json",
        page_url: "https://status.cursor.com",
    },
    StatusEndpoint {
        id: "copilot",
        summary_url: "https://www.githubstatus.com/api/v2/summary.json",
        page_url: "https://www.githubstatus.com",
    },
];

fn map_indicator(ind: &str) -> String {
    match ind {
        "none" | "operational" => "operational".into(),
        "minor" | "degraded_performance" => "minor".into(),
        "major" | "partial_outage" => "major".into(),
        "critical" | "major_outage" => "critical".into(),
        "maintenance" | "under_maintenance" => "maintenance".into(),
        _ => "operational".into(),
    }
}

pub async fn fetch_all_service_statuses(http: &Client) -> HashMap<String, ServiceStatus> {
    let mut handles = Vec::new();
    for ep in STATUS_ENDPOINTS {
        let c = http.clone();
        let id = ep.id;
        let url = ep.summary_url;
        let page = ep.page_url;
        handles.push(tokio::spawn(async move {
            let Ok(resp) = c.get(url).send().await else {
                return None;
            };
            if !resp.status().is_success() {
                return None;
            }
            let Ok(json) = resp.json::<Value>().await else {
                return None;
            };
            let indicator = json
                .get("status")
                .and_then(|s| s.get("indicator"))
                .and_then(|v| v.as_str())
                .unwrap_or("none");
            let description = json
                .get("status")
                .and_then(|s| s.get("description"))
                .and_then(|v| v.as_str())
                .unwrap_or("All Systems Operational")
                .to_string();

            let mut components = Vec::new();
            let mut focus = Vec::new();
            if let Some(arr) = json.get("components").and_then(|v| v.as_array()) {
                for comp in arr.iter().take(8) {
                    let cid = comp.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let name = comp.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let status = comp.get("status").and_then(|v| v.as_str()).unwrap_or("operational");
                    if !name.is_empty() {
                        if focus.len() < 3 {
                            focus.push(name.clone());
                        }
                        components.push(ServiceComponent {
                            id: cid,
                            name,
                            level: map_indicator(status),
                        });
                    }
                }
            }

            Some((
                id.to_string(),
                ServiceStatus {
                    level: map_indicator(indicator),
                    description,
                    page_url: page.to_string(),
                    checked_at: Utc::now().to_rfc3339(),
                    components,
                    focus,
                    elsewhere: Vec::new(),
                    uptime: None,
                },
            ))
        }));
    }

    let mut map = HashMap::new();
    for h in handles {
        if let Ok(Some((id, st))) = h.await {
            map.insert(id, st);
        }
    }
    map
}
