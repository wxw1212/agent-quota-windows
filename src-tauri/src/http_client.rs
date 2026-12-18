use crate::types::ProxyConfig;
use reqwest::{Client, Proxy};
use std::time::Duration;

pub fn build_http_client(proxy_cfg: &ProxyConfig, timeout_secs: u64) -> Client {
    let mut builder = Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .user_agent("QuotaBar/0.7.0 (Windows)");

    match proxy_cfg.mode.as_str() {
        "none" => {
            builder = builder.no_proxy();
        }
        "custom" => {
            if !proxy_cfg.url.trim().is_empty() {
                if let Ok(p) = Proxy::all(proxy_cfg.url.trim()) {
                    builder = builder.proxy(p);
                }
            }
        }
        _ => {
            // "system": reqwest automatically uses system proxy on Windows
        }
    }

    builder.build().unwrap_or_else(|_| Client::new())
}

pub fn build_loopback_client() -> Client {
    Client::builder()
        .timeout(Duration::from_secs(4))
        .no_proxy()
        .danger_accept_invalid_certs(true)
        .build()
        .unwrap_or_else(|_| Client::new())
}
