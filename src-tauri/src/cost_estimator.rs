use crate::types::{
    CostSource, CostSummary, DailyCost, DailyModelEntry, ModelSpend, SpendBreakdown,
};
use chrono::{DateTime, Duration, Local, TimeZone, Utc};
use rayon::prelude::*;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

struct Rates {
    input: f64,
    output: f64,
    cache_write_5m: f64,
    cache_write_1h: f64,
    cache_read: f64,
}

const PRICING_TABLE: &[(&str, Rates)] = &[
    ("fable", Rates { input: 10.0, output: 50.0, cache_write_5m: 12.5, cache_write_1h: 20.0, cache_read: 1.0 }),
    ("mythos", Rates { input: 10.0, output: 50.0, cache_write_5m: 12.5, cache_write_1h: 20.0, cache_read: 1.0 }),
    ("opus", Rates { input: 5.0, output: 25.0, cache_write_5m: 6.25, cache_write_1h: 10.0, cache_read: 0.5 }),
    ("sonnet-5", Rates { input: 2.0, output: 10.0, cache_write_5m: 2.5, cache_write_1h: 4.0, cache_read: 0.2 }),
    ("sonnet", Rates { input: 3.0, output: 15.0, cache_write_5m: 3.75, cache_write_1h: 6.0, cache_read: 0.3 }),
    ("haiku", Rates { input: 1.0, output: 5.0, cache_write_5m: 1.25, cache_write_1h: 2.0, cache_read: 0.1 }),
    ("gpt-5", Rates { input: 1.25, output: 10.0, cache_write_5m: 0.0, cache_write_1h: 0.0, cache_read: 0.125 }),
    ("codex", Rates { input: 1.25, output: 10.0, cache_write_5m: 0.0, cache_write_1h: 0.0, cache_read: 0.125 }),
    ("o3", Rates { input: 2.0, output: 8.0, cache_write_5m: 0.0, cache_write_1h: 0.0, cache_read: 0.5 }),
    ("o4", Rates { input: 1.1, output: 4.4, cache_write_5m: 0.0, cache_write_1h: 0.0, cache_read: 0.275 }),
    ("gpt-4.1", Rates { input: 2.0, output: 8.0, cache_write_5m: 0.0, cache_write_1h: 0.0, cache_read: 0.5 }),
    ("gpt-4o", Rates { input: 2.5, output: 10.0, cache_write_5m: 0.0, cache_write_1h: 0.0, cache_read: 1.25 }),
    ("gemini", Rates { input: 1.25, output: 10.0, cache_write_5m: 0.0, cache_write_1h: 0.0, cache_read: 0.31 }),
    ("deepseek", Rates { input: 0.27, output: 1.1, cache_write_5m: 0.0, cache_write_1h: 0.0, cache_read: 0.07 }),
];

fn rates_for_model(model: &str) -> Rates {
    let lower = model.to_lowercase();
    for (marker, rates) in PRICING_TABLE {
        if lower.contains(marker) {
            return Rates {
                input: rates.input,
                output: rates.output,
                cache_write_5m: rates.cache_write_5m,
                cache_write_1h: rates.cache_write_1h,
                cache_read: rates.cache_read,
            };
        }
    }
    Rates {
        input: 2.5,
        output: 10.0,
        cache_write_5m: 3.125,
        cache_write_1h: 5.0,
        cache_read: 0.25,
    }
}

struct ParsedEvent {
    ts_ms: i64,
    source: CostSource,
    model: String,
    dedup_key: Option<String>,
    input: u64,
    output: u64,
    cache_read: u64,
    cache_write_5m: u64,
    cache_write_1h: u64,
}

fn collect_jsonl_files(root: PathBuf, cutoff_ms: i64) -> Vec<(PathBuf, i64)> {
    if !root.exists() {
        return Vec::new();
    }
    WalkDir::new(root)
        .max_depth(7)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| {
            e.file_type().is_file()
                && e.path()
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|ext| ext == "jsonl")
                    .unwrap_or(false)
        })
        .filter_map(|e| {
            let meta = e.metadata().ok()?;
            if meta.len() > 80 * 1024 * 1024 {
                return None;
            }
            let mtime_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as i64)
                .unwrap_or(0);
            if mtime_ms < cutoff_ms {
                return None;
            }
            Some((e.into_path(), mtime_ms))
        })
        .collect()
}

fn parse_timestamp_ms(s: Option<&str>, fallback_ms: i64) -> i64 {
    s.and_then(|raw| DateTime::parse_from_rfc3339(raw).ok())
        .map(|dt| dt.timestamp_millis())
        .unwrap_or(fallback_ms)
}

fn parse_claude_file(path: &PathBuf, mtime_ms: i64) -> Vec<ParsedEvent> {
    let Ok(file) = File::open(path) else {
        return Vec::new();
    };
    let reader = BufReader::with_capacity(64 * 1024, file);
    let mut events = Vec::new();

    for line in reader.lines().map_while(Result::ok) {
        if !line.contains("\"usage\"") {
            continue;
        }
        let Ok(obj) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let msg = obj.get("message").unwrap_or(&obj);
        let Some(usage) = msg.get("usage") else {
            continue;
        };

        let msg_id = msg.get("id").and_then(|v| v.as_str());
        let req_id = obj
            .get("requestId")
            .or_else(|| msg.get("requestId"))
            .and_then(|v| v.as_str());
        let dedup_key = match (msg_id, req_id) {
            (Some(m), Some(r)) => Some(format!("{m}:{r}")),
            _ => None,
        };

        let ts_str = obj
            .get("timestamp")
            .or_else(|| msg.get("timestamp"))
            .and_then(|v| v.as_str());
        let ts_ms = parse_timestamp_ms(ts_str, mtime_ms);

        let model = msg
            .get("model")
            .and_then(|v| v.as_str())
            .unwrap_or("claude-sonnet")
            .to_string();

        let input = usage.get("input_tokens").and_then(|v| v.as_u64()).unwrap_or(0);
        let output = usage.get("output_tokens").and_then(|v| v.as_u64()).unwrap_or(0);
        let cache_read = usage
            .get("cache_read_input_tokens")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let cache_creation = usage.get("cache_creation");
        let cache_write_5m = cache_creation
            .and_then(|cc| cc.get("ephemeral_5m_input_tokens"))
            .and_then(|v| v.as_u64())
            .or_else(|| {
                usage
                    .get("cache_creation_input_tokens")
                    .and_then(|v| v.as_u64())
            })
            .unwrap_or(0);
        let cache_write_1h = cache_creation
            .and_then(|cc| cc.get("ephemeral_1h_input_tokens"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0);

        events.push(ParsedEvent {
            ts_ms,
            source: CostSource::ClaudeCode,
            model,
            dedup_key,
            input,
            output,
            cache_read,
            cache_write_5m,
            cache_write_1h,
        });
    }
    events
}

fn parse_codex_file(path: &PathBuf, mtime_ms: i64) -> Vec<ParsedEvent> {
    let Ok(file) = File::open(path) else {
        return Vec::new();
    };
    let reader = BufReader::with_capacity(64 * 1024, file);
    let mut events = Vec::new();
    let mut current_model = "gpt-5-codex".to_string();

    for line in reader.lines().map_while(Result::ok) {
        if line.contains("\"model\"") && line.len() < 4096 {
            if let Ok(obj) = serde_json::from_str::<Value>(&line) {
                if let Some(m) = obj
                    .get("payload")
                    .and_then(|p| p.get("model"))
                    .or_else(|| obj.get("model"))
                    .and_then(|v| v.as_str())
                {
                    current_model = m.to_string();
                }
            }
        }
        if !line.contains("token_count") {
            continue;
        }
        let Ok(obj) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let Some(info) = obj
            .get("payload")
            .and_then(|p| p.get("info"))
            .or_else(|| obj.get("info"))
            .and_then(|i| i.get("last_token_usage"))
        else {
            continue;
        };

        let ts_ms = parse_timestamp_ms(obj.get("timestamp").and_then(|v| v.as_str()), mtime_ms);
        let raw_input = info.get("input_tokens").and_then(|v| v.as_u64()).unwrap_or(0);
        let cached = info
            .get("cached_input_tokens")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let fresh_input = raw_input.saturating_sub(cached);
        let output = info.get("output_tokens").and_then(|v| v.as_u64()).unwrap_or(0);

        events.push(ParsedEvent {
            ts_ms,
            source: CostSource::CodexCLI,
            model: current_model.clone(),
            dedup_key: None,
            input: fresh_input,
            output,
            cache_read: cached,
            cache_write_5m: 0,
            cache_write_1h: 0,
        });
    }
    events
}

fn aggregate(slice: &[DailyCost]) -> SpendBreakdown {
    let mut by_source: HashMap<CostSource, f64> = HashMap::new();
    let mut tokens_by_source: HashMap<CostSource, u64> = HashMap::new();
    let mut billable_by_source: HashMap<CostSource, u64> = HashMap::new();
    let mut model_map: HashMap<String, ModelSpend> = HashMap::new();
    let mut usd = 0.0;
    let mut tokens = 0u64;
    let mut billable_tokens = 0u64;

    for d in slice {
        usd += d.usd;
        tokens += d.tokens;
        billable_tokens += d.billable_tokens;
        let ratio = if d.tokens > 0 {
            d.billable_tokens as f64 / d.tokens as f64
        } else {
            1.0
        };
        for (src, val) in &d.usd_by_source {
            *by_source.entry(src.clone()).or_insert(0.0) += *val;
        }
        for (src, val) in &d.by_source {
            *tokens_by_source.entry(src.clone()).or_insert(0) += *val;
            *billable_by_source.entry(src.clone()).or_insert(0) +=
                ((*val as f64) * ratio).round() as u64;
        }
        for (model, entry) in &d.by_model {
            let cur = model_map.entry(model.clone()).or_insert(ModelSpend {
                model: model.clone(),
                source: entry.source.clone(),
                usd: 0.0,
                tokens: 0,
                billable_tokens: 0,
            });
            cur.usd += entry.usd;
            cur.tokens += entry.tokens;
            cur.billable_tokens += ((entry.tokens as f64) * ratio).round() as u64;
        }
    }

    let mut models: Vec<ModelSpend> = model_map.into_values().collect();
    models.sort_by(|a, b| b.usd.partial_cmp(&a.usd).unwrap_or(std::cmp::Ordering::Equal));

    SpendBreakdown {
        usd: (usd * 10000.0).round() / 10000.0,
        tokens,
        billable_tokens,
        by_source,
        tokens_by_source,
        billable_by_source,
        models,
    }
}

pub fn scan_local_session_logs() -> CostSummary {
    let Some(home) = dirs::home_dir() else {
        return CostSummary::default();
    };

    let now_local = Local::now();
    let today_naive = now_local.date_naive();
    let today_midnight = Local
        .from_local_datetime(&today_naive.and_hms_opt(0, 0, 0).unwrap())
        .unwrap();
    let cutoff_dt = today_midnight - Duration::days(364);
    let cutoff_ms = cutoff_dt.timestamp_millis();

    let mut daily_order = Vec::with_capacity(365);
    let mut daily_map: HashMap<String, DailyCost> = HashMap::with_capacity(365);
    for offset in (0..=364).rev() {
        let day_str = (today_naive - Duration::days(offset))
            .format("%Y-%m-%d")
            .to_string();
        daily_order.push(day_str.clone());
        daily_map.insert(
            day_str.clone(),
            DailyCost {
                day: day_str,
                usd: 0.0,
                tokens: 0,
                billable_tokens: 0,
                by_source: HashMap::new(),
                usd_by_source: HashMap::new(),
                by_model: HashMap::new(),
            },
        );
    }

    let claude_files = collect_jsonl_files(home.join(".claude").join("projects"), cutoff_ms);
    let codex_files = collect_jsonl_files(home.join(".codex").join("sessions"), cutoff_ms);

    let claude_events: Vec<ParsedEvent> = claude_files
        .par_iter()
        .flat_map(|(p, m)| parse_claude_file(p, *m))
        .collect();
    let codex_events: Vec<ParsedEvent> = codex_files
        .par_iter()
        .flat_map(|(p, m)| parse_codex_file(p, *m))
        .collect();

    let mut seen_claude = HashSet::new();
    let mut deduplicated = 0u64;

    for ev in claude_events.into_iter().chain(codex_events.into_iter()) {
        if let Some(dk) = &ev.dedup_key {
            if !seen_claude.insert(dk.clone()) {
                deduplicated += 1;
                continue;
            }
        }
        if ev.ts_ms < cutoff_ms {
            continue;
        }
        let Some(dt) = Local.timestamp_millis_opt(ev.ts_ms).single() else {
            continue;
        };
        let key = dt.format("%Y-%m-%d").to_string();
        let Some(bucket) = daily_map.get_mut(&key) else {
            continue;
        };

        let r = rates_for_model(&ev.model);
        let usd = (ev.input as f64 * r.input
            + ev.output as f64 * r.output
            + ev.cache_read as f64 * r.cache_read
            + ev.cache_write_5m as f64 * r.cache_write_5m
            + ev.cache_write_1h as f64 * r.cache_write_1h)
            / 1_000_000.0;
        let billable = ev.input + ev.output;
        let total = billable + ev.cache_read + ev.cache_write_5m + ev.cache_write_1h;
        if total == 0 {
            continue;
        }

        bucket.usd += usd;
        bucket.tokens += total;
        bucket.billable_tokens += billable;
        *bucket.by_source.entry(ev.source.clone()).or_insert(0) += total;
        *bucket.usd_by_source.entry(ev.source.clone()).or_insert(0.0) += usd;
        let m_entry = bucket
            .by_model
            .entry(ev.model)
            .or_insert(DailyModelEntry {
                tokens: 0,
                usd: 0.0,
                source: ev.source,
            });
        m_entry.tokens += total;
        m_entry.usd += usd;
    }

    let daily: Vec<DailyCost> = daily_order
        .into_iter()
        .filter_map(|k| daily_map.remove(&k))
        .collect();

    let len = daily.len();
    let today_slice = if len >= 1 { &daily[len - 1..] } else { &[] };
    let yesterday_slice = if len >= 2 { &daily[len - 2..len - 1] } else { &[] };
    let window_slice = if len >= 30 { &daily[len - 30..] } else { &daily[..] };

    let today = aggregate(today_slice);
    let yesterday = aggregate(yesterday_slice);
    let window = aggregate(window_slice);

    let top_model = window.models.first().map(|m| m.model.clone());

    let mut periods = HashMap::new();
    let today_usd = today.usd;
    let today_tokens = today.tokens;
    let window_usd = window.usd;
    let window_tokens = window.tokens;
    periods.insert("today".to_string(), today);
    periods.insert("yesterday".to_string(), yesterday);
    periods.insert("window".to_string(), window);

    CostSummary {
        today_usd,
        today_tokens,
        window_usd,
        window_tokens,
        window_days: 30,
        top_model,
        deduplicated,
        daily,
        periods,
        scanned_at: Some(Utc::now().to_rfc3339()),
    }
}
