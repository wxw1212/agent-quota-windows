use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

fn home_dir() -> PathBuf {
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
}

fn appdata_dir() -> PathBuf {
    dirs::config_dir().unwrap_or_else(|| home_dir().join("AppData").join("Roaming"))
}

fn localappdata_dir() -> PathBuf {
    dirs::data_local_dir().unwrap_or_else(|| home_dir().join("AppData").join("Local"))
}

fn ide_storage_dir(app_name: &str) -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        return home_dir()
            .join("Library")
            .join("Application Support")
            .join(app_name)
            .join("User")
            .join("globalStorage")
            .join("state.vscdb");
    }
    #[cfg(not(target_os = "macos"))]
    {
        appdata_dir()
            .join(app_name)
            .join("User")
            .join("globalStorage")
            .join("state.vscdb")
    }
}

fn read_json_file(path: &PathBuf) -> Option<Value> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn run_cli(cmd: &str, args: &[&str]) -> Option<String> {
    let mut command = Command::new(cmd);
    command.args(args);
    #[cfg(windows)]
    command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    let output = command.output().ok()?;
    if !output.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}

pub struct CodexAuth {
    pub access_token: String,
    pub account_id: Option<String>,
}

pub fn read_codex_auth() -> Option<CodexAuth> {
    let candidates = [
        home_dir().join(".codex").join("auth.json"),
        appdata_dir().join("codex").join("auth.json"),
    ];
    for p in candidates {
        if let Some(root) = read_json_file(&p) {
            if let Some(tokens) = root.get("tokens") {
                if let Some(at) = tokens.get("access_token").and_then(|v| v.as_str()) {
                    if !at.is_empty() {
                        return Some(CodexAuth {
                            access_token: at.to_string(),
                            account_id: tokens
                                .get("account_id")
                                .and_then(|v| v.as_str())
                                .map(String::from),
                        });
                    }
                }
            }
        }
    }
    None
}

pub struct ClaudeAuth {
    pub access_token: String,
    pub plan: Option<String>,
}

pub fn read_claude_auth() -> Option<ClaudeAuth> {
    let candidates = [
        home_dir().join(".claude").join(".credentials.json"),
        home_dir().join(".claude").join("credentials.json"),
        appdata_dir().join("claude").join(".credentials.json"),
    ];
    for p in candidates {
        if let Some(root) = read_json_file(&p) {
            let oauth = root.get("claudeAiOauth");
            let token = oauth
                .and_then(|o| o.get("accessToken"))
                .or_else(|| root.get("accessToken"))
                .and_then(|v| v.as_str());
            if let Some(t) = token {
                if !t.is_empty() {
                    let plan = oauth
                        .and_then(|o| o.get("subscriptionType"))
                        .or_else(|| root.get("subscriptionType"))
                        .and_then(|v| v.as_str())
                        .map(|s| s.replace('_', " "));
                    return Some(ClaudeAuth {
                        access_token: t.to_string(),
                        plan,
                    });
                }
            }
        }
    }
    None
}

pub fn read_gemini_oauth() -> Option<(String, Option<String>)> {
    let candidates = [
        home_dir().join(".gemini").join("oauth_creds.json"),
        home_dir()
            .join(".gemini")
            .join("antigravity")
            .join("oauth_creds.json"),
    ];
    for p in candidates {
        if let Some(root) = read_json_file(&p) {
            if let Some(at) = root.get("access_token").and_then(|v| v.as_str()) {
                if !at.is_empty() {
                    let email = root.get("email").and_then(|v| v.as_str()).map(String::from);
                    return Some((at.to_string(), email));
                }
            }
        }
    }
    None
}

pub fn read_kimi_auth() -> Option<(String, String)> {
    let candidates = [
        home_dir().join(".kimi").join("credentials.json"),
        home_dir().join(".config").join("kimi").join("auth.json"),
        appdata_dir().join("kimi").join("auth.json"),
    ];
    for p in candidates {
        if let Some(root) = read_json_file(&p) {
            let token = root
                .get("access_token")
                .or_else(|| root.get("accessToken"))
                .or_else(|| root.get("token"))
                .and_then(|v| v.as_str());
            if let Some(t) = token {
                if !t.is_empty() {
                    let host = root
                        .get("host")
                        .or_else(|| root.get("base_url"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let edition = if host.contains("kimi.ai") {
                        "global"
                    } else {
                        "china"
                    };
                    return Some((t.to_string(), edition.to_string()));
                }
            }
        }
    }
    None
}

pub fn read_opencode_key() -> Option<String> {
    let candidates = [
        home_dir()
            .join(".local")
            .join("share")
            .join("opencode")
            .join("auth.json"),
        appdata_dir().join("opencode").join("auth.json"),
        localappdata_dir().join("opencode").join("auth.json"),
    ];
    for p in candidates {
        if let Some(root) = read_json_file(&p) {
            let key = root
                .get("opencode-go")
                .and_then(|o| o.get("key"))
                .or_else(|| root.get("opencode").and_then(|o| o.get("key")))
                .or_else(|| root.get("token"))
                .or_else(|| root.get("apiKey"))
                .and_then(|v| v.as_str());
            if let Some(k) = key {
                if !k.is_empty() {
                    return Some(k.to_string());
                }
            }
        }
    }
    None
}

pub fn read_copilot_token() -> Option<String> {
    let hosts_paths = [
        appdata_dir().join("GitHub CLI").join("hosts.yml"),
        home_dir().join(".config").join("gh").join("hosts.yml"),
    ];
    for p in hosts_paths {
        if let Ok(content) = fs::read_to_string(&p) {
            for line in content.lines() {
                let trimmed = line.trim();
                if let Some(rest) = trimmed.strip_prefix("oauth_token:") {
                    let tok = rest.trim();
                    if !tok.is_empty() {
                        return Some(tok.to_string());
                    }
                }
            }
        }
    }
    run_cli("gh", &["auth", "token"])
}

pub fn read_cursor_detected() -> bool {
    ide_storage_dir("Cursor").exists()
}

pub fn read_windsurf_detected() -> bool {
    ide_storage_dir("Windsurf").exists()
}

pub fn read_trae_detected() -> bool {
    ide_storage_dir("Trae CN").exists() || ide_storage_dir("Trae").exists()
}

pub fn read_jetbrains_detected() -> bool {
    #[cfg(target_os = "macos")]
    {
        return home_dir()
            .join("Library")
            .join("Application Support")
            .join("JetBrains")
            .exists();
    }
    #[cfg(not(target_os = "macos"))]
    {
        appdata_dir().join("JetBrains").exists()
    }
}
