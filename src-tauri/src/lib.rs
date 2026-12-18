mod config_store;
mod cost_estimator;
mod demo_data;
mod dpapi;
mod http_client;
mod local_api;
mod local_credentials;
mod providers;
mod status_pages;
mod tray_icon;
mod types;

use config_store::ConfigStore;
use local_api::LocalApiHandle;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, RwLock};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, Position, Size, WebviewUrl, WebviewWindowBuilder};
use types::{
    AppStateSnapshot, CostSummary, DeskCard, DisplayInfo, KeyAccount, ProviderPhase, QuotaConfig,
    Rect,
};

const APP_VERSION: &str = "0.7.0";
const TRAY_ID: &str = "main-tray";

pub struct ControllerState {
    pub store: Mutex<ConfigStore>,
    pub snapshot: Arc<RwLock<AppStateSnapshot>>,
    pub local_api: Mutex<Option<LocalApiHandle>>,
}

fn default_currency_rates() -> HashMap<String, f64> {
    HashMap::from([
        ("USD".into(), 1.0),
        ("CNY".into(), 7.25),
        ("EUR".into(), 0.92),
        ("GBP".into(), 0.79),
        ("JPY".into(), 153.0),
        ("HKD".into(), 7.80),
        ("SGD".into(), 1.34),
        ("KRW".into(), 1390.0),
        ("TWD".into(), 32.4),
        ("CAD".into(), 1.40),
        ("AUD".into(), 1.54),
    ])
}

fn collect_displays(app: &AppHandle) -> Vec<DisplayInfo> {
    let primary = app.primary_monitor().ok().flatten();
    let primary_name = primary.as_ref().and_then(|m| m.name().cloned());
    app.available_monitors()
        .unwrap_or_default()
        .into_iter()
        .enumerate()
        .map(|(idx, m)| {
            let pos = m.position();
            let size = m.size();
            let scale = m.scale_factor();
            let w = (size.width as f64 / scale).round() as i32;
            let h = (size.height as f64 / scale).round() as i32;
            let x = (pos.x as f64 / scale).round() as i32;
            let y = (pos.y as f64 / scale).round() as i32;
            let is_primary = m.name().cloned() == primary_name || idx == 0;
            DisplayInfo {
                id: (idx + 1) as i64,
                label: m
                    .name()
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("Display {}", idx + 1)),
                primary: is_primary,
                bounds: Rect {
                    x,
                    y,
                    width: w,
                    height: h,
                },
                work_area: Rect {
                    x,
                    y,
                    width: w,
                    height: (h - 48).max(200),
                },
            }
        })
        .collect()
}

fn emit_state(app: &AppHandle, state: &ControllerState) {
    let snap = state.snapshot.read().unwrap().clone();
    let _ = app.emit("qb:state", snap);
    update_tray_from_snapshot(app, state);
}

fn update_tray_from_snapshot(app: &AppHandle, state: &ControllerState) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    let snap = state.snapshot.read().unwrap().clone();
    let cfg = &snap.config;
    if cfg.icon_mode == "hidden" {
        let _ = tray.set_visible(false);
        return;
    }
    let _ = tray.set_visible(true);

    let selected_id = cfg
        .selected
        .as_deref()
        .or_else(|| cfg.enabled.first().map(|s| s.as_str()));
    let used_pct = selected_id.and_then(|id| match snap.phases.get(id) {
        Some(ProviderPhase::Loaded { snapshot }) | Some(ProviderPhase::Stale { snapshot, .. }) => {
            snapshot.windows.iter().filter_map(|w| w.used_percent).next()
        }
        _ => None,
    });

    let img = tray_icon::render_tray_icon(
        &cfg.icon_style,
        &cfg.icon_mode,
        &cfg.meter_mode,
        used_pct,
        used_pct,
        used_pct,
        cfg.alerts.warning_threshold,
        cfg.alerts.critical_threshold,
        true,
    );
    let _ = tray.set_icon(Some(img));
}

fn sync_local_api(state: &ControllerState) {
    let cfg = state.snapshot.read().unwrap().config.clone();
    let mut guard = state.local_api.lock().unwrap();
    if cfg.local_api_enabled {
        let needs_restart = guard
            .as_ref()
            .map(|h| h.port != cfg.local_api_port)
            .unwrap_or(true);
        if needs_restart {
            if let Some(mut old) = guard.take() {
                old.stop();
            }
            *guard = Some(LocalApiHandle::start(
                cfg.local_api_port,
                Arc::clone(&state.snapshot),
            ));
        }
    } else if let Some(mut old) = guard.take() {
        old.stop();
    }
}

async fn run_refresh_all(app: AppHandle) {
    let state = app.state::<ControllerState>();
    let (cfg, secrets_map) = {
        let store = state.store.lock().unwrap();
        let cfg = store.get().clone();
        let mut s_map = HashMap::new();
        for id in &cfg.enabled {
            let active_key = cfg
                .active_key_accounts
                .get(id)
                .map(|acc| format!("{id}:{acc}"))
                .unwrap_or_else(|| id.clone());
            if let Some(sec) = store.get_secret(&active_key).or_else(|| store.get_secret(id)) {
                s_map.insert(id.clone(), sec);
            }
        }
        (cfg, s_map)
    };

    if cfg.demo_mode {
        {
            let mut snap = state.snapshot.write().unwrap();
            snap.phases = demo_data::build_demo_snapshots();
            snap.service_status = demo_data::build_demo_status();
            snap.last_refresh_at = Some(chrono::Utc::now().to_rfc3339());
            snap.is_force_refreshing = false;
            snap.loading_providers.clear();
            snap.tick += 1;
        }
        emit_state(&app, &state);
        return;
    }

    {
        let mut snap = state.snapshot.write().unwrap();
        snap.is_force_refreshing = true;
        snap.loading_providers = cfg.enabled.clone();
    }
    emit_state(&app, &state);

    let http = http_client::build_http_client(&cfg.proxy, 12);
    let loopback = http_client::build_loopback_client();

    let status_http = http.clone();
    let status_handle = tokio::spawn(async move {
        status_pages::fetch_all_service_statuses(&status_http).await
    });

    let mut handles = Vec::new();
    for id in cfg.enabled.clone() {
        let http_c = http.clone();
        let loop_c = loopback.clone();
        let sec = secrets_map.get(&id).cloned();
        handles.push(tokio::spawn(async move {
            let phase = providers::fetch_provider_live(&id, &http_c, &loop_c, sec).await;
            (id, phase)
        }));
    }

    let mut results = HashMap::new();
    for h in handles {
        if let Ok((id, phase)) = h.await {
            results.insert(id, phase);
        }
    }
    let statuses = status_handle.await.unwrap_or_default();

    {
        let mut snap = state.snapshot.write().unwrap();
        for (id, st) in statuses {
            snap.service_status.insert(id, st);
        }
        for (id, phase) in results {
            if let ProviderPhase::Loaded { snapshot } = &phase {
                if let Some(pct) = snapshot.windows.iter().filter_map(|w| w.used_percent).next() {
                    let hist = snap.history.entry(id.clone()).or_default();
                    hist.push(pct);
                    if hist.len() > 24 {
                        hist.remove(0);
                    }
                }
            }
            snap.phases.insert(id, phase);
        }
        snap.is_force_refreshing = false;
        snap.loading_providers.clear();
        snap.last_refresh_at = Some(chrono::Utc::now().to_rfc3339());
        snap.next_refresh_at = (chrono::Utc::now()
            + chrono::Duration::minutes(cfg.refresh_minutes.max(1) as i64))
        .to_rfc3339();
        snap.tick += 1;
    }
    emit_state(&app, &state);
}

fn sync_surface_windows(app: &AppHandle, cfg: &QuotaConfig) {
    let monitor = app.primary_monitor().ok().flatten();
    let (sw, sh) = monitor
        .map(|m| {
            let s = m.scale_factor();
            (m.size().width as f64 / s, m.size().height as f64 / s)
        })
        .unwrap_or((1920.0, 1080.0));

    // 1. Top Island
    if cfg.presentation == "island" {
        if let Some(w) = app.get_webview_window("island") {
            let _ = w.show();
        } else {
            let _ = WebviewWindowBuilder::new(app, "island", WebviewUrl::App("index.html#/island".into()))
                .title("QuotaBar Island")
                .inner_size(240.0, 44.0)
                .position((sw - 240.0) / 2.0, 8.0)
                .decorations(false)
                .transparent(true)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(false)
                .build();
        }
    } else if let Some(w) = app.get_webview_window("island") {
        let _ = w.hide();
    }

    // 2. Edge Dock + Callout
    if cfg.presentation == "edgeDock" {
        let dock_x = if cfg.dock_edge == "left" { 0.0 } else { (sw - 56.0).max(0.0) };
        if let Some(w) = app.get_webview_window("dock") {
            let _ = w.set_position(Position::Logical(tauri::LogicalPosition::new(dock_x, (sh - 340.0) / 2.0)));
            let _ = w.show();
        } else {
            let _ = WebviewWindowBuilder::new(app, "dock", WebviewUrl::App("index.html#/dock".into()))
                .title("QuotaBar Dock")
                .inner_size(56.0, 340.0)
                .position(dock_x, (sh - 340.0) / 2.0)
                .decorations(false)
                .transparent(true)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(false)
                .build();
        }
    } else {
        if let Some(w) = app.get_webview_window("dock") {
            let _ = w.hide();
        }
        if let Some(w) = app.get_webview_window("dockCallout") {
            let _ = w.hide();
        }
    }

    // 3. Desktop Cards
    let active_labels: std::collections::HashSet<String> = if cfg.widget_enabled {
        cfg.desk_cards.iter().map(|c| format!("widget-{}", c.id)).collect()
    } else {
        std::collections::HashSet::new()
    };

    for (label, win) in app.webview_windows() {
        if label.starts_with("widget-") && !active_labels.contains(&label) {
            let _ = win.close();
        }
    }

    if cfg.widget_enabled {
        for card in &cfg.desk_cards {
            let label = format!("widget-{}", card.id);
            if let Some(win) = app.get_webview_window(&label) {
                let _ = win.set_always_on_top(cfg.widget_always_on_top);
                let _ = win.show();
            } else {
                let (cw, ch) = match card.size.as_str() {
                    "small" => (210.0, 140.0),
                    "large" => (320.0, 240.0),
                    _ => (260.0, 185.0),
                };
                let wx = (card.x * (sw - cw)).clamp(12.0, (sw - cw - 12.0).max(12.0));
                let wy = (card.y * (sh - ch)).clamp(12.0, (sh - ch - 48.0).max(12.0));
                let route = format!("index.html#/widget/{}", card.id);
                let _ = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(route.into()))
                    .title("QuotaBar Card")
                    .inner_size(cw, ch)
                    .position(wx, wy)
                    .decorations(false)
                    .transparent(true)
                    .always_on_top(cfg.widget_always_on_top)
                    .skip_taskbar(true)
                    .resizable(false)
                    .build();
            }
        }
    }
}

fn ensure_or_show_menu_panel(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("menu") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
        } else {
            let _ = win.show();
            let _ = win.set_focus();
        }
        return;
    }

    let mut builder = WebviewWindowBuilder::new(app, "menu", WebviewUrl::App("index.html#/menu".into()))
        .title("QuotaBar")
        .inner_size(372.0, 560.0)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true);

    if let Ok(Some(monitor)) = app.primary_monitor() {
        let scale = monitor.scale_factor();
        let sw = monitor.size().width as f64 / scale;
        let sh = monitor.size().height as f64 / scale;
        builder = builder.position((sw - 388.0).max(16.0), (sh - 620.0).max(16.0));
    }

    if let Ok(win) = builder.build() {
        let w_clone = win.clone();
        win.on_window_event(move |event| {
            if let tauri::WindowEvent::Focused(false) = event {
                let _ = w_clone.hide();
            }
        });
    }
}

#[tauri::command]
fn qb_get_state(state: tauri::State<'_, ControllerState>) -> AppStateSnapshot {
    state.snapshot.read().unwrap().clone()
}

#[tauri::command]
fn qb_update_config(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    patch: serde_json::Value,
) -> AppStateSnapshot {
    let new_cfg = {
        let mut store = state.store.lock().unwrap();
        store.update_patch(patch)
    };
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.config = new_cfg.clone();
        snap.tick += 1;
    }
    sync_local_api(&state);
    sync_surface_windows(&app, &new_cfg);
    emit_state(&app, &state);
    state.snapshot.read().unwrap().clone()
}

#[tauri::command]
async fn qb_refresh_all(app: AppHandle) {
    run_refresh_all(app).await;
}

#[tauri::command]
async fn qb_refresh_provider(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    id: String,
) -> Result<(), String> {
    let (cfg, secret) = {
        let store = state.store.lock().unwrap();
        let cfg = store.get().clone();
        let sec = store.get_secret(&id);
        (cfg, sec)
    };
    let http = http_client::build_http_client(&cfg.proxy, 12);
    let loopback = http_client::build_loopback_client();
    let phase = providers::fetch_provider_live(&id, &http, &loopback, secret).await;
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.phases.insert(id, phase);
        snap.tick += 1;
    }
    emit_state(&app, &state);
    Ok(())
}

#[tauri::command]
async fn qb_test_provider(
    state: tauri::State<'_, ControllerState>,
    id: String,
) -> Result<serde_json::Value, String> {
    let (cfg, secret) = {
        let store = state.store.lock().unwrap();
        (store.get().clone(), store.get_secret(&id))
    };
    let http = http_client::build_http_client(&cfg.proxy, 10);
    let loopback = http_client::build_loopback_client();
    let phase = providers::fetch_provider_live(&id, &http, &loopback, secret).await;
    let res = match phase {
        ProviderPhase::Loaded { .. } => serde_json::json!({ "ok": true, "message": "Connected" }),
        ProviderPhase::Failed { message } | ProviderPhase::Notice { message } => {
            serde_json::json!({ "ok": false, "message": message })
        }
        _ => serde_json::json!({ "ok": true, "message": "OK" }),
    };
    Ok(res)
}

#[tauri::command]
fn qb_set_credential(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    id: String,
    secret: String,
    key_account_id: Option<String>,
) {
    let key = key_account_id
        .map(|acc| format!("{id}:{acc}"))
        .unwrap_or_else(|| id.clone());
    let configured_map = {
        let mut store = state.store.lock().unwrap();
        store.set_secret(key, secret);
        providers::detect_configured_providers(&store)
    };
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.configured_map = configured_map;
        snap.tick += 1;
    }
    emit_state(&app, &state);
}

#[tauri::command]
fn qb_clear_credential(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    id: String,
    key_account_id: Option<String>,
) {
    let key = key_account_id
        .map(|acc| format!("{id}:{acc}"))
        .unwrap_or_else(|| id.clone());
    let configured_map = {
        let mut store = state.store.lock().unwrap();
        store.clear_secret(&key);
        providers::detect_configured_providers(&store)
    };
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.configured_map = configured_map;
        snap.tick += 1;
    }
    emit_state(&app, &state);
}

#[tauri::command]
fn qb_add_key_account(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    id: String,
    name: String,
    secret: String,
) {
    let acc_id = format!("acc-{}", chrono::Utc::now().timestamp_millis());
    let masked = if secret.len() > 8 {
        Some(format!("{}…{}", &secret[..4], &secret[secret.len() - 4..]))
    } else {
        Some("••••".into())
    };
    let (cfg, configured_map) = {
        let mut store = state.store.lock().unwrap();
        store.set_secret(format!("{id}:{acc_id}"), secret);
        let mut cfg = store.get().clone();
        cfg.key_accounts.entry(id.clone()).or_default().push(KeyAccount {
            id: acc_id.clone(),
            name,
            masked,
        });
        cfg.active_key_accounts.insert(id.clone(), acc_id);
        store.set_config(cfg.clone());
        (cfg, providers::detect_configured_providers(&store))
    };
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.config = cfg;
        snap.configured_map = configured_map;
        snap.tick += 1;
    }
    emit_state(&app, &state);
}

#[tauri::command]
fn qb_remove_key_account(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    id: String,
    account_id: String,
) {
    let (cfg, configured_map) = {
        let mut store = state.store.lock().unwrap();
        store.clear_secret(&format!("{id}:{account_id}"));
        let mut cfg = store.get().clone();
        if let Some(list) = cfg.key_accounts.get_mut(&id) {
            list.retain(|a| a.id != account_id);
        }
        if cfg.active_key_accounts.get(&id).map(|s| s == &account_id).unwrap_or(false) {
            cfg.active_key_accounts.remove(&id);
        }
        store.set_config(cfg.clone());
        (cfg, providers::detect_configured_providers(&store))
    };
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.config = cfg;
        snap.configured_map = configured_map;
        snap.tick += 1;
    }
    emit_state(&app, &state);
}

#[tauri::command]
fn qb_set_active_key_account(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    id: String,
    account_id: Option<String>,
) {
    let cfg = {
        let mut store = state.store.lock().unwrap();
        let mut cfg = store.get().clone();
        match account_id {
            Some(acc) => {
                cfg.active_key_accounts.insert(id, acc);
            }
            None => {
                cfg.active_key_accounts.remove(&id);
            }
        }
        store.set_config(cfg.clone());
        cfg
    };
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.config = cfg;
        snap.tick += 1;
    }
    emit_state(&app, &state);
}

#[tauri::command]
fn qb_open_settings(app: AppHandle, section: Option<String>, provider: Option<String>) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.show();
        let _ = win.set_focus();
        let _ = app.emit(
            "qb:settingsNavigate",
            serde_json::json!({ "section": section, "provider": provider }),
        );
        return;
    }
    if let Ok(win) = WebviewWindowBuilder::new(&app, "settings", WebviewUrl::App("index.html#/settings".into()))
        .title("QuotaBar Settings")
        .inner_size(940.0, 660.0)
        .min_inner_size(760.0, 520.0)
        .decorations(false)
        .center()
        .build()
    {
        let _ = win.show();
    }
}

#[tauri::command]
fn qb_open_share_studio(app: AppHandle) {
    if let Some(win) = app.get_webview_window("share") {
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }
    let _ = WebviewWindowBuilder::new(&app, "share", WebviewUrl::App("index.html#/share".into()))
        .title("QuotaBar Share Studio")
        .inner_size(1160.0, 780.0)
        .decorations(false)
        .center()
        .build();
}

#[tauri::command]
fn qb_close_menu_panel(app: AppHandle) {
    if let Some(win) = app.get_webview_window("menu") {
        let _ = win.hide();
    }
}

#[tauri::command]
fn qb_open_menu_panel(app: AppHandle) {
    ensure_or_show_menu_panel(&app);
}

#[tauri::command]
fn qb_resize_menu_panel(app: AppHandle, height: f64) {
    if let Some(win) = app.get_webview_window("menu") {
        let h = height.clamp(220.0, 760.0);
        let _ = win.set_size(Size::Logical(tauri::LogicalSize::new(372.0, h)));
        if let Ok(Some(monitor)) = app.primary_monitor() {
            let scale = monitor.scale_factor();
            let sw = monitor.size().width as f64 / scale;
            let sh = monitor.size().height as f64 / scale;
            let _ = win.set_position(Position::Logical(tauri::LogicalPosition::new(
                (sw - 388.0).max(16.0),
                (sh - h - 56.0).max(16.0),
            )));
        }
    }
}

#[tauri::command]
fn qb_set_island_expanded(
    app: AppHandle,
    expanded: bool,
    height: Option<f64>,
    width: Option<f64>,
) {
    if let Some(win) = app.get_webview_window("island") {
        let w = if expanded { width.unwrap_or(460.0) } else { 240.0 };
        let h = if expanded { height.unwrap_or(320.0) } else { 44.0 };
        let _ = win.set_size(Size::Logical(tauri::LogicalSize::new(w, h)));
        if let Ok(Some(monitor)) = app.primary_monitor() {
            let scale = monitor.scale_factor();
            let sw = monitor.size().width as f64 / scale;
            let _ = win.set_position(Position::Logical(tauri::LogicalPosition::new(
                ((sw - w) / 2.0).max(8.0),
                8.0,
            )));
        }
    }
}

#[tauri::command]
fn qb_set_dock_expanded(_expanded: bool) {}

#[tauri::command]
fn qb_show_dock_callout(
    app: AppHandle,
    provider: Option<String>,
    _y_offset: Option<f64>,
    detail: Option<bool>,
) {
    let _ = app.emit(
        "qb:dockCallout",
        serde_json::json!({ "provider": provider, "detail": detail.unwrap_or(false) }),
    );
}

#[tauri::command]
fn qb_resize_dock_callout(app: AppHandle, height: f64) {
    if let Some(win) = app.get_webview_window("dockCallout") {
        let _ = win.set_size(Size::Logical(tauri::LogicalSize::new(286.0, height.clamp(120.0, 520.0))));
    }
}

#[tauri::command]
fn qb_set_dock_callout_hovered(_hovered: bool) {}

#[tauri::command]
fn qb_set_ignore_mouse(window: tauri::WebviewWindow, ignore: bool) {
    let _ = (window, ignore);
}

#[tauri::command]
fn qb_update_desk_card(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    card_id: String,
    patch: serde_json::Value,
) {
    let cfg = {
        let mut store = state.store.lock().unwrap();
        let mut cfg = store.get().clone();
        for card in &mut cfg.desk_cards {
            if card.id == card_id {
                if let Ok(mut cv) = serde_json::to_value(&*card) {
                    if let (Some(co), Some(po)) = (cv.as_object_mut(), patch.as_object()) {
                        for (k, v) in po {
                            co.insert(k.clone(), v.clone());
                        }
                        if let Ok(updated) = serde_json::from_value::<DeskCard>(cv) {
                            *card = updated;
                        }
                    }
                }
            }
        }
        store.set_config(cfg.clone());
        cfg
    };
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.config = cfg;
        snap.tick += 1;
    }
    emit_state(&app, &state);
}

#[tauri::command]
fn qb_add_desk_card(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    _near_id: Option<String>,
) {
    let cfg = {
        let mut store = state.store.lock().unwrap();
        let mut cfg = store.get().clone();
        cfg.desk_cards.push(DeskCard {
            id: format!("card-{}", chrono::Utc::now().timestamp_millis()),
            style: "focus".into(),
            size: "medium".into(),
            provider: None,
            source: None,
            x: 0.85,
            y: 0.25,
        });
        store.set_config(cfg.clone());
        cfg
    };
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.config = cfg.clone();
        snap.tick += 1;
    }
    sync_surface_windows(&app, &cfg);
    emit_state(&app, &state);
}

#[tauri::command]
fn qb_remove_desk_card(
    app: AppHandle,
    state: tauri::State<'_, ControllerState>,
    card_id: String,
) {
    let cfg = {
        let mut store = state.store.lock().unwrap();
        let mut cfg = store.get().clone();
        cfg.desk_cards.retain(|c| c.id != card_id);
        store.set_config(cfg.clone());
        cfg
    };
    {
        let mut snap = state.snapshot.write().unwrap();
        snap.config = cfg.clone();
        snap.tick += 1;
    }
    sync_surface_windows(&app, &cfg);
    emit_state(&app, &state);
}

#[tauri::command]
fn qb_move_desk_card(window: tauri::WebviewWindow, _card_id: String, dx: i32, dy: i32) {
    if let Ok(pos) = window.outer_position() {
        let _ = window.set_position(Position::Physical(PhysicalPosition::new(pos.x + dx, pos.y + dy)));
    }
}

#[tauri::command]
fn qb_open_external(url: String) {
    let _ = open::that(url);
}

#[tauri::command]
fn qb_copy_image_data_url(data_url: String, text: Option<String>) -> bool {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let Ok(mut clipboard) = arboard::Clipboard::new() else {
        return false;
    };
    if let Some(b64) = data_url.split(',').nth(1) {
        if let Ok(png_bytes) = STANDARD.decode(b64) {
            if let Ok(img) = tauri::image::Image::from_bytes(&png_bytes) {
                let img_data = arboard::ImageData {
                    width: img.width() as usize,
                    height: img.height() as usize,
                    bytes: std::borrow::Cow::Borrowed(img.rgba()),
                };
                return clipboard.set_image(img_data).is_ok();
            }
        }
    }
    if let Some(t) = text {
        return clipboard.set_text(t).is_ok();
    }
    false
}

#[tauri::command]
async fn qb_save_image_data_url(
    app: AppHandle,
    data_url: String,
    default_filename: String,
) -> bool {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use tauri_plugin_dialog::DialogExt;

    let Some(b64) = data_url.split(',').nth(1) else {
        return false;
    };
    let Ok(bytes) = STANDARD.decode(b64) else {
        return false;
    };

    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_file_name(&default_filename)
        .add_filter("PNG Image", &["png"])
        .save_file(move |path| {
            let _ = tx.send(path);
        });

    if let Ok(Some(file_path)) = rx.await {
        if let Ok(path) = file_path.into_path() {
            return std::fs::write(path, bytes).is_ok();
        }
    }
    false
}

#[tauri::command]
fn qb_window_control(window: tauri::WebviewWindow, action: String) {
    match action.as_str() {
        "minimize" => {
            let _ = window.minimize();
        }
        "maximize" => {
            if window.is_maximized().unwrap_or(false) {
                let _ = window.unmaximize();
            } else {
                let _ = window.maximize();
            }
        }
        "close" => {
            let _ = window.close();
        }
        _ => {}
    }
}

#[tauri::command]
fn qb_quit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let handle = app.handle().clone();
            let config_dir = handle
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::path::PathBuf::from("."));
            let store = ConfigStore::load(config_dir);
            let cfg = store.get().clone();
            let configured_map = providers::detect_configured_providers(&store);
            let displays = collect_displays(&handle);

            let initial_snapshot = AppStateSnapshot {
                version: APP_VERSION.into(),
                platform: std::env::consts::OS.into(),
                system_locale: "zh-CN".into(),
                system_dark: true,
                config: cfg.clone(),
                phases: HashMap::new(),
                service_status: HashMap::new(),
                history: HashMap::new(),
                cost: CostSummary::default(),
                logs_ready: false,
                is_force_refreshing: false,
                loading_providers: Vec::new(),
                last_refresh_at: None,
                next_refresh_at: (chrono::Utc::now() + chrono::Duration::minutes(5)).to_rfc3339(),
                currency_rates: default_currency_rates(),
                configured_map,
                displays,
                recent_resets: Vec::new(),
                tick: 1,
            };

            let state = ControllerState {
                store: Mutex::new(store),
                snapshot: Arc::new(RwLock::new(initial_snapshot)),
                local_api: Mutex::new(None),
            };
            sync_local_api(&state);
            sync_surface_windows(&handle, &cfg);
            app.manage(state);

            // Build system tray
            let refresh_item = MenuItem::with_id(&handle, "refresh", "Refresh Now", true, None::<&str>)?;
            let settings_item = MenuItem::with_id(&handle, "settings", "Settings", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(&handle, "quit", "Quit QuotaBar", true, None::<&str>)?;
            let tray_menu = Menu::with_items(&handle, &[&refresh_item, &settings_item, &quit_item])?;

            let initial_icon = tray_icon::render_tray_icon(
                &cfg.icon_style,
                &cfg.icon_mode,
                &cfg.meter_mode,
                None,
                None,
                None,
                cfg.alerts.warning_threshold,
                cfg.alerts.critical_threshold,
                true,
            );

            TrayIconBuilder::with_id(TRAY_ID)
                .icon(initial_icon)
                .tooltip("QuotaBar")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "refresh" => {
                        let app_c = app.clone();
                        tauri::async_runtime::spawn(async move {
                            run_refresh_all(app_c).await;
                        });
                    }
                    "settings" => qb_open_settings(app.clone(), None, None),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        ensure_or_show_menu_panel(tray.app_handle());
                    }
                })
                .build(&handle)?;

            ensure_or_show_menu_panel(&handle);

            // Background: parallel Rust log scan
            let app_scan = handle.clone();
            tauri::async_runtime::spawn(async move {
                let cost = tokio::task::spawn_blocking(cost_estimator::scan_local_session_logs)
                    .await
                    .unwrap_or_default();
                let st = app_scan.state::<ControllerState>();
                {
                    let mut snap = st.snapshot.write().unwrap();
                    snap.cost = cost;
                    snap.logs_ready = true;
                    snap.tick += 1;
                }
                emit_state(&app_scan, &st);
            });

            // Background: initial live refresh + periodic timer
            let app_refresh = handle.clone();
            tauri::async_runtime::spawn(async move {
                run_refresh_all(app_refresh.clone()).await;
                loop {
                    let mins = {
                        let st = app_refresh.state::<ControllerState>();
                        let m = st.snapshot.read().unwrap().config.refresh_minutes.max(1);
                        m
                    };
                    tokio::time::sleep(std::time::Duration::from_secs(mins * 60)).await;
                    run_refresh_all(app_refresh.clone()).await;
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            qb_get_state,
            qb_update_config,
            qb_refresh_all,
            qb_refresh_provider,
            qb_test_provider,
            qb_set_credential,
            qb_clear_credential,
            qb_add_key_account,
            qb_remove_key_account,
            qb_set_active_key_account,
            qb_open_settings,
            qb_open_share_studio,
            qb_close_menu_panel,
            qb_open_menu_panel,
            qb_resize_menu_panel,
            qb_set_island_expanded,
            qb_set_dock_expanded,
            qb_show_dock_callout,
            qb_resize_dock_callout,
            qb_set_dock_callout_hovered,
            qb_set_ignore_mouse,
            qb_update_desk_card,
            qb_add_desk_card,
            qb_remove_desk_card,
            qb_move_desk_card,
            qb_open_external,
            qb_copy_image_data_url,
            qb_save_image_data_url,
            qb_window_control,
            qb_quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running QuotaBar Tauri application");
}
