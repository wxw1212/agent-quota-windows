import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import https from 'node:https';
import { execFile } from 'node:child_process';
import { formatWindowTitle, t } from '../../shared/format';
import type { UsageSnapshot, UsageWindow } from '../../shared/types';
import { httpRequest } from '../services/httpClient';
import { readGeminiOAuth } from '../services/localCredentials';

const HOME = os.homedir();
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');
const DAEMON_DIR = path.join(HOME, '.gemini', 'antigravity', 'daemon');
const SERVICE_NAME = 'exa.language_server_pb.LanguageServerService';

interface HubRecord {
  pid: number;
  httpsPort?: number;
  httpPort?: number;
  csrfToken: string;
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: any) {
    return err?.code === 'EPERM';
  }
}

function findActiveHubs(): HubRecord[] {
  if (!fs.existsSync(DAEMON_DIR)) return [];
  let entries: string[];
  try {
    entries = fs.readdirSync(DAEMON_DIR);
  } catch {
    return [];
  }
  const files = entries
    .filter((f) => f.startsWith('hub_') && f.endsWith('.json'))
    .map((f) => {
      const full = path.join(DAEMON_DIR, f);
      let mtime = 0;
      try {
        mtime = fs.statSync(full).mtimeMs;
      } catch {}
      return { full, mtime };
    })
    .sort((a, b) => b.mtime - a.mtime);

  const hubs: HubRecord[] = [];
  for (const { full } of files) {
    try {
      const obj = JSON.parse(fs.readFileSync(full, 'utf8'));
      const pid = Number(obj.pid);
      const csrfToken = typeof (obj.csrfToken ?? obj.csrf_token) === 'string' ? (obj.csrfToken ?? obj.csrf_token) : '';
      const httpsPort = typeof (obj.httpsPort ?? obj.https_port) === 'number' ? (obj.httpsPort ?? obj.https_port) : undefined;
      const httpPort = typeof (obj.httpPort ?? obj.http_port) === 'number' ? (obj.httpPort ?? obj.http_port) : undefined;
      if (pid > 0 && csrfToken && (httpsPort || httpPort) && isPidAlive(pid)) {
        hubs.push({ pid, httpsPort, httpPort, csrfToken });
      }
    } catch {
      // ignore malformed hub file
    }
  }
  return hubs;
}

function callLoopbackRPC(
  scheme: 'https' | 'http',
  port: number,
  csrfToken: string,
  method: string
): Promise<any | null> {
  return new Promise((resolve) => {
    const payload = JSON.stringify({
      metadata: {
        ideName: 'antigravity',
        extensionName: 'antigravity',
        ideVersion: 'unknown',
        locale: 'en',
      },
    });
    const reqOpts: https.RequestOptions = {
      hostname: '127.0.0.1',
      port,
      path: `/${SERVICE_NAME}/${method}`,
      method: 'POST',
      timeout: 4000,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'Connect-Protocol-Version': '1',
        'X-Codeium-Csrf-Token': csrfToken,
      },
      // Exact equivalent of AntigravityLocal.Loopback: self-signed cert accepted for 127.0.0.1 only
      ...(scheme === 'https' ? { rejectUnauthorized: false } : {}),
    };

    const transport = scheme === 'https' ? https : http;
    const req = transport.request(reqOpts, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
      res.on('end', () => {
        if (res.statusCode !== 200) {
          resolve(null);
          return;
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          resolve(null);
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
    req.write(payload);
    req.end();
  });
}

function normalizeGroupName(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\s+models$/i, '').trim();
  return trimmed || 'Antigravity';
}

function parseWindowSeconds(raw?: string): number | undefined {
  if (!raw) return undefined;
  const v = raw.toLowerCase();
  if (v.endsWith('weekly') || v.endsWith('week')) return 604800;
  if (v.endsWith('daily') || v.endsWith('day')) return 86400;
  if (v.endsWith('monthly') || v.endsWith('month')) return 2592000;
  const m = v.match(/(\d+)h$/);
  if (m) return Number(m[1]) * 3600;
  return undefined;
}

function parseFlexibleISO(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.replace(/(\.\d{3})\d+/, '$1');
  const ms = Date.parse(trimmed);
  return Number.isNaN(ms) ? undefined : new Date(ms).toISOString();
}

function parseQuotaSummary(data: any, isZh: boolean, planName?: string, account?: string, source?: string): UsageSnapshot | null {
  const groups = data?.response?.groups ?? data?.groups;
  if (!Array.isArray(groups)) return null;

  const windows: UsageWindow[] = [];
  for (const group of groups) {
    const scope = normalizeGroupName(group.displayName ?? group.name);
    const rawBuckets = Array.isArray(group.buckets) ? group.buckets : [];
    const parsed: Array<{ sec: number; bucket: any }> = [];
    for (const b of rawBuckets) {
      if (b.disabled === true) continue;
      const sec = parseWindowSeconds(b.window ?? b.bucketId ?? b.id);
      if (!sec) continue;
      parsed.push({ sec, bucket: b });
    }
    parsed.sort((a, b) => a.sec - b.sec);
    for (const { sec, bucket } of parsed) {
      const rem = Math.min(Math.max(Number(bucket.remainingFraction ?? bucket.remaining_fraction ?? 0), 0), 1);
      const winTitle = formatWindowTitle(sec, isZh);
      windows.push({
        id: `${scope}-${sec}`,
        title: `${winTitle} · ${scope}`,
        usedPercent: (1 - rem) * 100,
        resetsAt: parseFlexibleISO(bucket.resetTime ?? bucket.reset_time),
        windowSeconds: sec,
        scope,
      });
    }
  }
  if (windows.length === 0) return null;
  return {
    planName,
    account,
    source,
    windows,
    fetchedAt: new Date().toISOString(),
  };
}

function parseUserStatus(data: any): { planName?: string; account?: string } {
  const userStatus = data?.userStatus;
  if (!userStatus) return {};
  const planName = userStatus?.planStatus?.planInfo?.planName || undefined;
  const account = userStatus?.email || undefined;
  return { planName, account };
}

function parseUserStatusQuotaFallback(data: any, isZh: boolean): UsageSnapshot | null {
  const userStatus = data?.userStatus;
  if (!userStatus) return null;
  const { planName, account } = parseUserStatus(data);
  const configs = userStatus?.cascadeModelConfigData?.clientModelConfigs;
  if (!Array.isArray(configs)) return null;

  const byLabel = new Map<string, { label: string; remaining: number; resetsAt?: string }>();
  for (const cfg of configs) {
    const q = cfg?.quotaInfo;
    if (!q || typeof q.remainingFraction !== 'number') continue;
    const label = String(cfg.label || cfg.modelOrAlias?.model || '').trim();
    if (!label) continue;
    const rem = Math.min(1, Math.max(0, q.remainingFraction));
    const existing = byLabel.get(label);
    if (!existing || rem < existing.remaining) {
      byLabel.set(label, { label, remaining: rem, resetsAt: parseFlexibleISO(q.resetTime) });
    }
  }
  if (byLabel.size === 0) return null;

  const windows: UsageWindow[] = Array.from(byLabel.values())
    .slice(0, 6)
    .map((item) => ({
      id: item.label,
      title: item.label,
      scope: item.label,
      usedPercent: (1 - item.remaining) * 100,
      resetsAt: item.resetsAt,
      windowSeconds: 18000,
    }));

  return {
    planName,
    account,
    source: 'Antigravity',
    windows,
    fetchedAt: new Date().toISOString(),
  };
}

async function readFromRunningHub(isZh: boolean): Promise<UsageSnapshot | null> {
  const hubs = findActiveHubs();
  for (const hub of hubs) {
    const endpoints: Array<{ scheme: 'https' | 'http'; port: number }> = [];
    if (hub.httpsPort) endpoints.push({ scheme: 'https', port: hub.httpsPort });
    if (hub.httpPort) endpoints.push({ scheme: 'http', port: hub.httpPort });

    for (const { scheme, port } of endpoints) {
      const summary = await callLoopbackRPC(scheme, port, hub.csrfToken, 'RetrieveUserQuotaSummary');
      const status = await callLoopbackRPC(scheme, port, hub.csrfToken, 'GetUserStatus');
      const { planName, account } = parseUserStatus(status);
      if (summary) {
        const snap = parseQuotaSummary(summary, isZh, planName, account, 'Antigravity');
        if (snap) return snap;
      }
      if (status) {
        const fallback = parseUserStatusQuotaFallback(status, isZh);
        if (fallback) return fallback;
      }
    }
  }
  return null;
}

// Tier 2: agy CLI (`agy -p /usage --output-format json`) with 5-minute cache
let agyCache: { snap: UsageSnapshot; at: number } | null = null;

function locateAgyExecutable(): string | null {
  const candidates = [
    path.join(LOCALAPPDATA, 'Programs', 'Antigravity', 'bin', 'agy.cmd'),
    path.join(LOCALAPPDATA, 'Programs', 'Antigravity', 'agy.exe'),
    path.join(LOCALAPPDATA, 'Programs', 'Antigravity', 'resources', 'app', 'bin', 'agy.cmd'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return 'agy';
}

function readFromAgyCLI(isZh: boolean): Promise<UsageSnapshot | null> {
  if (agyCache && Date.now() - agyCache.at < 300_000) {
    return Promise.resolve(agyCache.snap);
  }
  const bin = locateAgyExecutable();
  if (!bin) return Promise.resolve(null);

  return new Promise((resolve) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quotabar-agy-'));
    execFile(
      bin,
      ['-p', '/usage', '--output-format', 'json'],
      {
        cwd: tmpDir,
        timeout: 45_000,
        windowsHide: true,
        env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' },
      },
      (err, stdout) => {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {}
        if (err || !stdout) {
          resolve(null);
          return;
        }
        try {
          const report = JSON.parse(stdout);
          if (report?.status === 'SUCCESS' && report?.command?.name === 'usage') {
            const snap = parseQuotaSummary({ groups: report.command?.data?.groups }, isZh, undefined, undefined, 'agy');
            if (snap) {
              agyCache = { snap, at: Date.now() };
              resolve(snap);
              return;
            }
          }
        } catch {
          // ignore parse error
        }
        resolve(null);
      }
    );
  });
}

// Tier 3: Standalone OAuth token (~/.gemini/jetski-standalone-oauth-token)
function readStandaloneToken(): { accessToken: string; email?: string } | null {
  const p = path.join(HOME, '.gemini', 'jetski-standalone-oauth-token');
  try {
    if (!fs.existsSync(p)) return null;
    const root = JSON.parse(fs.readFileSync(p, 'utf8'));
    const tok = root.token ?? root;
    if (typeof tok?.access_token === 'string' && tok.access_token) {
      return {
        accessToken: tok.access_token,
        email: root.id_token_email || tok.id_token_email || undefined,
      };
    }
  } catch {}
  return null;
}

async function readFromCloudAPI(accessToken: string, email: string | undefined, isZh: boolean): Promise<UsageSnapshot> {
  const base = 'https://cloudcode-pa.googleapis.com/v1internal';
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'User-Agent': 'antigravity',
  };

  let projectId: string | undefined;
  let planName: string | undefined;
  try {
    const assistRes = await httpRequest(`${base}:loadCodeAssist`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        metadata: { ideType: 'ANTIGRAVITY', platform: 'PLATFORM_UNSPECIFIED', pluginType: 'GEMINI' },
      }),
    });
    if (assistRes.ok) {
      const a = assistRes.json<any>();
      planName = a?.paidTier?.name || a?.currentTier?.name || undefined;
      projectId =
        typeof a?.cloudaicompanionProject === 'string'
          ? a.cloudaicompanionProject
          : a?.cloudaicompanionProject?.id || a?.cloudaicompanionProject?.projectId;
    }
  } catch {}

  const projectBody = projectId ? JSON.stringify({ project: projectId }) : '{}';

  const summaryRes = await httpRequest(`${base}:retrieveUserQuotaSummary`, {
    method: 'POST',
    headers,
    body: projectBody,
  });
  if (summaryRes.ok) {
    const snap = parseQuotaSummary(summaryRes.json(), isZh, planName, email, 'Cloud Code');
    if (snap) return snap;
  }

  const quotaRes = await httpRequest(`${base}:retrieveUserQuota`, {
    method: 'POST',
    headers,
    body: projectBody,
  });
  if (!quotaRes.ok) throw new Error(`HTTP ${quotaRes.status}`);
  const body = quotaRes.json<any>();
  const buckets = Array.isArray(body?.buckets) ? body.buckets : [];
  const windows: UsageWindow[] = buckets.slice(0, 6).map((b: any, idx: number) => ({
    id: b.modelId || `bucket-${idx}`,
    title: b.modelId || t(isZh, 'Model quota', '模型额度'),
    scope: b.modelId,
    usedPercent: typeof b.remainingFraction === 'number' ? Math.min(100, Math.max(0, (1 - b.remainingFraction) * 100)) : undefined,
    resetsAt: parseFlexibleISO(b.resetTime),
    windowSeconds: 18000,
  }));
  if (windows.length === 0) throw new Error(t(isZh, 'No quota windows reported.', '未返回额度窗口。'));
  return { planName, account: email, source: 'Cloud Code', windows, fetchedAt: new Date().toISOString() };
}

export function detectAntigravityLocal(): { configured: boolean; sourceSummary?: string } {
  const hubs = findActiveHubs();
  if (hubs.length > 0) return { configured: true, sourceSummary: 'Antigravity Hub' };
  if (readStandaloneToken()) return { configured: true, sourceSummary: '~/.gemini/jetski-standalone-oauth-token' };
  if (readGeminiOAuth()) return { configured: true, sourceSummary: '~/.gemini/oauth_creds.json' };
  if (fs.existsSync(path.join(LOCALAPPDATA, 'Programs', 'Antigravity'))) {
    return { configured: true, sourceSummary: 'Antigravity App' };
  }
  return { configured: false };
}

export async function fetchAntigravityLive(isZh: boolean): Promise<UsageSnapshot> {
  // 1. Running Antigravity hub (exact same primary route as macOS QuotaBar!)
  const fromHub = await readFromRunningHub(isZh);
  if (fromHub) return fromHub;

  // 2. agy CLI (`agy -p /usage --output-format json`)
  const fromCLI = await readFromAgyCLI(isZh);
  if (fromCLI) return fromCLI;

  // 3. Saved standalone OAuth token
  const standalone = readStandaloneToken();
  if (standalone) {
    return readFromCloudAPI(standalone.accessToken, standalone.email, isZh);
  }

  // 4. Gemini CLI OAuth fallback
  const gemini = readGeminiOAuth();
  if (gemini) {
    return readFromCloudAPI(gemini.accessToken, gemini.email, isZh);
  }

  throw new Error(
    t(
      isZh,
      'Open Antigravity and sign in (active hub in ~/.gemini/antigravity/daemon/hub_*.json), or sign in with `agy` / Gemini CLI.',
      '请先打开并登录 Antigravity（会自动连接 ~/.gemini/antigravity/daemon/hub_*.json），或使用 `agy` / Gemini CLI 登录。'
    )
  );
}
