use crate::types::AppStateSnapshot;
use axum::{extract::State, routing::get, Json, Router};
use std::sync::{Arc, RwLock};
use tokio::task::JoinHandle;

type SharedSnapshot = Arc<RwLock<AppStateSnapshot>>;

async fn handle_limits(State(state): State<SharedSnapshot>) -> Json<serde_json::Value> {
    let snap = state.read().unwrap().clone();
    Json(serde_json::json!({
        "version": snap.version,
        "lastRefreshAt": snap.last_refresh_at,
        "providers": snap.phases,
    }))
}

async fn handle_spend(State(state): State<SharedSnapshot>) -> Json<serde_json::Value> {
    let snap = state.read().unwrap().clone();
    Json(serde_json::json!({
        "currency": snap.config.currency,
        "cost": snap.cost,
    }))
}

pub struct LocalApiHandle {
    task: Option<JoinHandle<()>>,
    pub port: u16,
}

impl LocalApiHandle {
    pub fn stop(&mut self) {
        if let Some(t) = self.task.take() {
            t.abort();
        }
    }

    pub fn start(port: u16, shared: SharedSnapshot) -> Self {
        let app = Router::new()
            .route("/v1/limits", get(handle_limits))
            .route("/v1/spend", get(handle_spend))
            .with_state(shared);

        let task = tokio::spawn(async move {
            let addr = format!("127.0.0.1:{port}");
            if let Ok(listener) = tokio::net::TcpListener::bind(&addr).await {
                let _ = axum::serve(listener, app).await;
            }
        });

        Self {
            task: Some(task),
            port,
        }
    }
}
