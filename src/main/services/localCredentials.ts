import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const HOME = os.homedir();
const APPDATA = process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming');
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');

function readJsonFile(filePath: string): Record<string, any> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function runCli(cmd: string, args: string[], timeoutMs = 4000): string | null {
  try {
    const out = execFileSync(cmd, args, {
      timeout: timeoutMs,
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.trim() || null;
  } catch {
    return null;
  }
}

export interface CodexAuth {
  accessToken: string;
  accountId?: string;
}

export function readCodexAuth(): CodexAuth | null {
  const candidates = [
    path.join(HOME, '.codex', 'auth.json'),
    path.join(APPDATA, 'codex', 'auth.json'),
  ];
  for (const p of candidates) {
    const root = readJsonFile(p);
    const tokens = root?.tokens;
    if (tokens && typeof tokens.access_token === 'string' && tokens.access_token.length > 0) {
      return {
        accessToken: tokens.access_token,
        accountId: typeof tokens.account_id === 'string' ? tokens.account_id : undefined,
      };
    }
  }
  return null;
}

export interface ClaudeAuth {
  accessToken: string;
  plan?: string;
  expiresAt?: number;
}

export function readClaudeAuth(): ClaudeAuth | null {
  const candidates = [
    path.join(HOME, '.claude', '.credentials.json'),
    path.join(HOME, '.claude', 'credentials.json'),
    path.join(APPDATA, 'claude', '.credentials.json'),
  ];
  for (const p of candidates) {
    const root = readJsonFile(p);
    if (!root) continue;
    const oauth = root.claudeAiOauth;
    const token = oauth?.accessToken ?? root.accessToken;
    if (typeof token === 'string' && token.length > 0) {
      const sub = oauth?.subscriptionType ?? root.subscriptionType;
      const plan = typeof sub === 'string' ? sub.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : undefined;
      return {
        accessToken: token,
        plan,
        expiresAt: typeof oauth?.expiresAt === 'number' ? oauth.expiresAt : undefined,
      };
    }
  }
  return null;
}

export function readGrokAuth(): string | null {
  const root = readJsonFile(path.join(HOME, '.grok', 'auth.json'));
  const token = root?.accessToken ?? root?.token ?? root?.api_key ?? root?.session_token;
  return typeof token === 'string' && token.length > 0 ? token : null;
}

export function readGeminiOAuth(): { accessToken: string; refreshToken?: string; email?: string } | null {
  const candidates = [
    path.join(HOME, '.gemini', 'oauth_creds.json'),
    path.join(HOME, '.gemini', 'antigravity', 'oauth_creds.json'),
  ];
  for (const p of candidates) {
    const root = readJsonFile(p);
    if (root && typeof root.access_token === 'string' && root.access_token.length > 0) {
      return {
        accessToken: root.access_token,
        refreshToken: typeof root.refresh_token === 'string' ? root.refresh_token : undefined,
        email: typeof root.email === 'string' ? root.email : undefined,
      };
    }
  }
  return null;
}

export function readKimiAuth(): { token: string; edition: 'china' | 'global' } | null {
  const candidates = [
    path.join(HOME, '.kimi', 'credentials.json'),
    path.join(HOME, '.config', 'kimi', 'auth.json'),
    path.join(APPDATA, 'kimi', 'auth.json'),
  ];
  for (const p of candidates) {
    const root = readJsonFile(p);
    const token = root?.access_token ?? root?.accessToken ?? root?.token;
    if (typeof token === 'string' && token.length > 0) {
      const host = String(root?.host ?? root?.base_url ?? '');
      return { token, edition: host.includes('kimi.ai') ? 'global' : 'china' };
    }
  }
  return null;
}

export function readOpenCodeKey(): string | null {
  const candidates = [
    path.join(HOME, '.local', 'share', 'opencode', 'auth.json'),
    path.join(APPDATA, 'opencode', 'auth.json'),
    path.join(LOCALAPPDATA, 'opencode', 'auth.json'),
  ];
  for (const p of candidates) {
    const root = readJsonFile(p);
    const key = root?.['opencode-go']?.key ?? root?.opencode?.key ?? root?.token ?? root?.apiKey;
    if (typeof key === 'string' && key.length > 0) return key;
  }
  return null;
}

export function readMiniMaxAuth(): { accessToken: string; region: 'global' | 'china' } | null {
  const candidates = [
    path.join(HOME, '.minimax', 'auth.json'),
    path.join(APPDATA, 'MiniMax', 'auth.json'),
  ];
  for (const p of candidates) {
    const root = readJsonFile(p);
    const token = root?.access_token ?? root?.accessToken;
    if (typeof token === 'string' && token.length > 0) {
      const region = String(root?.region ?? '').toLowerCase().includes('cn') ? 'china' : 'global';
      return { accessToken: token, region };
    }
  }
  return null;
}

export function readZaiAuth(): string | null {
  const candidates = [
    path.join(HOME, '.zcode', 'auth.json'),
    path.join(APPDATA, 'ZCode', 'auth.json'),
  ];
  for (const p of candidates) {
    const root = readJsonFile(p);
    const token = root?.apiKey ?? root?.api_key ?? root?.token;
    if (typeof token === 'string' && token.length > 0) return token;
  }
  return null;
}

export function readCopilotToken(): string | null {
  // Check GitHub CLI hosts.yml first (instant, no process spawn)
  const hostsPaths = [
    path.join(APPDATA, 'GitHub CLI', 'hosts.yml'),
    path.join(HOME, '.config', 'gh', 'hosts.yml'),
  ];
  for (const p of hostsPaths) {
    try {
      if (fs.existsSync(p)) {
        const content = fs.readFileSync(p, 'utf8');
        const m = content.match(/oauth_token:\s*([^\s]+)/);
        if (m?.[1]) return m[1].trim();
      }
    } catch {
      // ignore
    }
  }
  return runCli('gh', ['auth', 'token'], 3000);
}

export function readOpenAIEnvKey(): string | null {
  return process.env.OPENAI_ADMIN_KEY || process.env.OPENAI_API_KEY || null;
}

export function readFactoryEnvKey(): string | null {
  try {
    const envPath = path.join(HOME, '.factory', '.env');
    if (!fs.existsSync(envPath)) return null;
    const text = fs.readFileSync(envPath, 'utf8');
    const m = text.match(/^\s*FACTORY_API_KEY\s*=\s*(.+)$/m);
    return m?.[1]?.trim().replace(/^["']|["']$/g, '') || null;
  } catch {
    return null;
  }
}

export function readCursorLocalDetected(): boolean {
  return fs.existsSync(path.join(APPDATA, 'Cursor', 'User', 'globalStorage', 'state.vscdb'));
}

export function readWindsurfLocalDetected(): boolean {
  return fs.existsSync(path.join(APPDATA, 'Windsurf', 'User', 'globalStorage', 'state.vscdb'));
}

export function readTraeLocalDetected(): boolean {
  return fs.existsSync(path.join(APPDATA, 'Trae CN', 'User', 'globalStorage', 'state.vscdb'));
}

export function readJetBrainsDetected(): boolean {
  return fs.existsSync(path.join(APPDATA, 'JetBrains'));
}

export function readClineAuth(): string | null {
  const candidates = [
    path.join(HOME, '.cline', 'auth.json'),
    path.join(HOME, '.config', 'cline', 'auth.json'),
  ];
  for (const p of candidates) {
    const root = readJsonFile(p);
    const token = root?.apiKey ?? root?.token ?? root?.accessToken;
    if (typeof token === 'string' && token.length > 0) return token;
  }
  return null;
}

export function readKiloAuth(): string | null {
  const candidates = [
    path.join(HOME, '.kilo', 'auth.json'),
    path.join(HOME, '.config', 'kilo', 'auth.json'),
  ];
  for (const p of candidates) {
    const root = readJsonFile(p);
    const token = root?.apiKey ?? root?.token ?? root?.accessToken;
    if (typeof token === 'string' && token.length > 0) return token;
  }
  return null;
}

export function runArkCliUsage(): string | null {
  return runCli('arkcli', ['usage', 'plan', '--format', 'json'], 8000);
}
