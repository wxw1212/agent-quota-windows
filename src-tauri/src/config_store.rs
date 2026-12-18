use crate::dpapi;
use crate::types::QuotaConfig;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

pub struct ConfigStore {
    config_path: PathBuf,
    secrets_path: PathBuf,
    config: QuotaConfig,
    secrets: HashMap<String, String>,
}

impl ConfigStore {
    pub fn load(base_dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&base_dir);
        let config_path = base_dir.join("config.json");
        let secrets_path = base_dir.join("secrets.json");

        let config = fs::read_to_string(&config_path)
            .ok()
            .and_then(|s| serde_json::from_str::<QuotaConfig>(&s).ok())
            .unwrap_or_default();

        let encrypted_map: HashMap<String, String> = fs::read_to_string(&secrets_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        let mut secrets = HashMap::new();
        for (k, v) in encrypted_map {
            if let Ok(plain) = dpapi::unprotect_string(&v) {
                secrets.insert(k, plain);
            }
        }

        Self {
            config_path,
            secrets_path,
            config,
            secrets,
        }
    }

    pub fn get(&self) -> &QuotaConfig {
        &self.config
    }

    pub fn update_patch(&mut self, patch: serde_json::Value) -> QuotaConfig {
        if let Ok(mut current_val) = serde_json::to_value(&self.config) {
            if let (Some(curr_obj), Some(patch_obj)) =
                (current_val.as_object_mut(), patch.as_object())
            {
                for (k, v) in patch_obj {
                    curr_obj.insert(k.clone(), v.clone());
                }
                if let Ok(merged) = serde_json::from_value::<QuotaConfig>(current_val) {
                    self.config = merged;
                    self.save_config();
                }
            }
        }
        self.config.clone()
    }

    pub fn set_config(&mut self, cfg: QuotaConfig) {
        self.config = cfg;
        self.save_config();
    }

    fn save_config(&self) {
        if let Ok(json) = serde_json::to_string_pretty(&self.config) {
            let _ = fs::write(&self.config_path, json);
        }
    }

    pub fn get_secret(&self, key: &str) -> Option<String> {
        self.secrets.get(key).cloned()
    }

    pub fn has_secret(&self, key: &str) -> bool {
        self.secrets.get(key).map(|s| !s.is_empty()).unwrap_or(false)
    }

    pub fn set_secret(&mut self, key: String, plain: String) {
        self.secrets.insert(key, plain);
        self.save_secrets();
    }

    pub fn clear_secret(&mut self, key: &str) {
        self.secrets.remove(key);
        self.save_secrets();
    }

    fn save_secrets(&self) {
        let mut encrypted = HashMap::new();
        for (k, v) in &self.secrets {
            if let Ok(enc) = dpapi::protect_string(v) {
                encrypted.insert(k.clone(), enc);
            }
        }
        if let Ok(json) = serde_json::to_string_pretty(&encrypted) {
            let _ = fs::write(&self.secrets_path, json);
        }
    }
}
