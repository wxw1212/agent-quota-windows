import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { safeStorage } from 'electron';
import { DEFAULT_CONFIG } from '../../shared/defaults';
import type { ProviderID, QuotaConfig } from '../../shared/types';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'quotabar');
const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');
const SECRETS_PATH = path.join(CONFIG_DIR, 'secrets.enc');

function ensureDir(): void {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
}

export class ConfigStore {
  private config: QuotaConfig;
  private secrets: Record<string, string> = {};

  constructor() {
    ensureDir();
    this.config = this.loadConfig();
    this.secrets = this.loadSecrets();
  }

  private loadConfig(): QuotaConfig {
    try {
      if (!fs.existsSync(CONFIG_PATH)) return structuredClone(DEFAULT_CONFIG);
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      return {
        ...structuredClone(DEFAULT_CONFIG),
        ...raw,
        alerts: { ...DEFAULT_CONFIG.alerts, ...(raw.alerts ?? {}) },
        proxy: { ...DEFAULT_CONFIG.proxy, ...(raw.proxy ?? {}) },
        deskCards: Array.isArray(raw.deskCards) && raw.deskCards.length > 0 ? raw.deskCards : DEFAULT_CONFIG.deskCards,
      };
    } catch {
      return structuredClone(DEFAULT_CONFIG);
    }
  }

  private saveConfig(): void {
    ensureDir();
    const tmp = `${CONFIG_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2), 'utf8');
    fs.renameSync(tmp, CONFIG_PATH);
  }

  private loadSecrets(): Record<string, string> {
    try {
      if (!fs.existsSync(SECRETS_PATH)) return {};
      const raw = fs.readFileSync(SECRETS_PATH);
      if (safeStorage.isEncryptionAvailable()) {
        const plain = safeStorage.decryptString(raw);
        return JSON.parse(plain) as Record<string, string>;
      }
      return JSON.parse(raw.toString('utf8')) as Record<string, string>;
    } catch {
      return {};
    }
  }

  private saveSecrets(): void {
    ensureDir();
    const json = JSON.stringify(this.secrets);
    const payload = safeStorage.isEncryptionAvailable()
      ? safeStorage.encryptString(json)
      : Buffer.from(json, 'utf8');
    const tmp = `${SECRETS_PATH}.tmp`;
    fs.writeFileSync(tmp, payload);
    fs.renameSync(tmp, SECRETS_PATH);
  }

  get(): QuotaConfig {
    return this.config;
  }

  update(patch: Partial<QuotaConfig>): QuotaConfig {
    this.config = {
      ...this.config,
      ...patch,
      alerts: patch.alerts ? { ...this.config.alerts, ...patch.alerts } : this.config.alerts,
      proxy: patch.proxy ? { ...this.config.proxy, ...patch.proxy } : this.config.proxy,
    };
    this.saveConfig();
    return this.config;
  }

  private secretKey(id: ProviderID, keyAccountId?: string): string {
    return keyAccountId ? `${id}::${keyAccountId}` : id;
  }

  getCredential(id: ProviderID, keyAccountId?: string): string | undefined {
    const activeId = keyAccountId ?? this.config.activeKeyAccounts[id];
    if (activeId) {
      const k = this.secrets[this.secretKey(id, activeId)];
      if (k) return k;
    }
    return this.secrets[this.secretKey(id)];
  }

  hasStoredCredential(id: ProviderID): boolean {
    if (this.secrets[id]) return true;
    const prefix = `${id}::`;
    return Object.keys(this.secrets).some((k) => k.startsWith(prefix) && !!this.secrets[k]);
  }

  setCredential(id: ProviderID, secret: string, keyAccountId?: string): void {
    const trimmed = secret.trim();
    const key = this.secretKey(id, keyAccountId);
    if (!trimmed) {
      delete this.secrets[key];
    } else {
      this.secrets[key] = trimmed;
    }
    this.saveSecrets();
  }

  clearCredential(id: ProviderID, keyAccountId?: string): void {
    delete this.secrets[this.secretKey(id, keyAccountId)];
    this.saveSecrets();
  }
}
