import { ALL_PROVIDERS, PROVIDER_MAP } from '../../shared/providers';
import { formatWindowTitle, formatNativeAmount, t } from '../../shared/format';
import type { ProviderID, UsageSnapshot, UsageWindow } from '../../shared/types';
import { ConfigStore } from '../services/configStore';
import { httpRequest } from '../services/httpClient';
import * as local from '../services/localCredentials';
import { detectAntigravityLocal, fetchAntigravityLive } from './antigravityProvider';

function isoFromEpochOrStr(v: unknown): string | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) {
    const ms = v > 1e12 ? v : v * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof v === 'string' && v.trim()) {
    const num = Number(v);
    if (!Number.isNaN(num) && num > 1e9) {
      return new Date(num > 1e12 ? num : num * 1000).toISOString();
    }
    const ms = Date.parse(v);
    if (!Number.isNaN(ms)) return new Date(ms).toISOString();
  }
  return undefined;
}

function clampPct(n: unknown): number | undefined {
  const num = typeof n === 'number' ? n : typeof n === 'string' ? Number(n) : NaN;
  if (!Number.isFinite(num)) return undefined;
  return Math.min(Math.max(num, 0), 100);
}

export function detectConfiguredProviders(config: ConfigStore): Partial<Record<ProviderID, { configured: boolean; hasStoredCredential: boolean; sourceSummary?: string }>> {
  const map: Partial<Record<ProviderID, { configured: boolean; hasStoredCredential: boolean; sourceSummary?: string }>> = {};
  for (const meta of ALL_PROVIDERS) {
    const hasStored = config.hasStoredCredential(meta.id);
    let localSource: string | undefined;
    switch (meta.id) {
      case 'codex':
        if (local.readCodexAuth()) localSource = '~/.codex/auth.json';
        break;
      case 'claude':
        if (local.readClaudeAuth()) localSource = '~/.claude/.credentials.json';
        break;
      case 'cursor':
        if (local.readCursorLocalDetected()) localSource = 'Cursor AppData';
        break;
      case 'kimi':
        if (local.readKimiAuth()) localSource = '~/.kimi';
        break;
      case 'zai':
        if (local.readZaiAuth()) localSource = '~/.zcode/auth.json';
        break;
      case 'opencode-go':
        if (local.readOpenCodeKey()) localSource = 'OpenCode CLI';
        break;
      case 'minimax':
        if (local.readMiniMaxAuth()) localSource = '~/.minimax/auth.json';
        break;
      case 'antigravity': {
        const ag = detectAntigravityLocal();
        if (ag.configured) localSource = ag.sourceSummary || 'Antigravity';
        break;
      }
      case 'grok':
        if (local.readGrokAuth()) localSource = '~/.grok/auth.json';
        break;
      case 'copilot':
        if (local.readCopilotToken()) localSource = 'GitHub CLI';
        break;
      case 'openai':
        if (local.readOpenAIEnvKey()) localSource = 'OPENAI_API_KEY';
        break;
      case 'factory':
        if (local.readFactoryEnvKey()) localSource = '~/.factory/.env';
        break;
      case 'windsurf':
        if (local.readWindsurfLocalDetected()) localSource = 'Windsurf AppData';
        break;
      case 'trae':
        if (local.readTraeLocalDetected()) localSource = 'Trae CN AppData';
        break;
      case 'jetbrains':
        if (local.readJetBrainsDetected()) localSource = 'JetBrains AppData';
        break;
      case 'cline':
        if (local.readClineAuth()) localSource = '~/.cline/auth.json';
        break;
      case 'kilo':
        if (local.readKiloAuth()) localSource = '~/.kilo/auth.json';
        break;
    }
    map[meta.id] = {
      configured: hasStored || Boolean(localSource),
      hasStoredCredential: hasStored,
      sourceSummary: hasStored ? 'DPAPI Keychain' : localSource,
    };
  }
  return map;
}

export async function fetchProviderLive(id: ProviderID, config: ConfigStore, isZh: boolean): Promise<UsageSnapshot> {
  const stored = config.getCredential(id);
  const now = new Date().toISOString();

  switch (id) {
    case 'codex': {
      const localAuth = local.readCodexAuth();
      const accessToken = stored || localAuth?.accessToken;
      const accountId = localAuth?.accountId;
      if (!accessToken) throw new Error(t(isZh, PROVIDER_MAP.codex.setupHintEn, PROVIDER_MAP.codex.setupHintZh));
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      };
      if (accountId) headers['ChatGPT-Account-Id'] = accountId;
      const res = await httpRequest('https://chatgpt.com/backend-api/wham/usage', { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const windows: UsageWindow[] = [];
      const addWin = (w: any, idPrefix: string, scope?: string, extra = false) => {
        if (!w) return;
        const sec = typeof w.limit_window_seconds === 'number' ? w.limit_window_seconds : undefined;
        const resetsAt =
          isoFromEpochOrStr(w.reset_at) ??
          (typeof w.reset_after_seconds === 'number'
            ? new Date(Date.now() + w.reset_after_seconds * 1000).toISOString()
            : undefined);
        const title = sec ? formatWindowTitle(sec, isZh) : t(isZh, 'Quota', '额度');
        windows.push({
          id: `${idPrefix}-${sec ?? title}`,
          title: scope ? `${scope} · ${title}` : title,
          usedPercent: clampPct(w.used_percent),
          resetsAt,
          windowSeconds: sec,
          scope,
          extra,
        });
      };
      addWin(body.rate_limit?.primary_window, 'primary');
      addWin(body.rate_limit?.secondary_window, 'secondary');
      for (const add of body.additional_rate_limits ?? []) {
        const name = add.limit_name || add.metered_feature;
        addWin(add.rate_limit?.primary_window, `extra-${name}`, name, true);
        addWin(add.rate_limit?.secondary_window, `extra2-${name}`, name, true);
      }
      const planRaw = String(body.plan_type ?? '').toLowerCase();
      const planMap: Record<string, string> = {
        prolite: 'Pro 100',
        pro: 'Pro 200',
        promax: 'Pro 500',
        plus: 'Plus',
      };
      return {
        planName: planMap[planRaw] || (body.plan_type ? String(body.plan_type).replace(/_/g, ' ') : undefined),
        account: body.email || body.account_id || accountId,
        source: 'Codex CLI',
        windows,
        fetchedAt: now,
      };
    }

    case 'claude': {
      const localAuth = local.readClaudeAuth();
      const token = stored || localAuth?.accessToken;
      if (!token) throw new Error(t(isZh, PROVIDER_MAP.claude.setupHintEn, PROVIDER_MAP.claude.setupHintZh));
      const res = await httpRequest('https://api.anthropic.com/api/oauth/usage', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'anthropic-beta': 'oauth-2025-04-20',
          'User-Agent': 'claude-code/2.1.0',
        },
      });
      if (res.status === 429) throw new Error(t(isZh, 'Rate limited by Anthropic API', '触发 Anthropic 频率限制'));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const windows: UsageWindow[] = [];
      const pushBucket = (key: string, title: string, sec?: number, scope?: string) => {
        const b = body[key];
        if (!b || b.utilization === undefined || b.utilization === null) return;
        windows.push({
          id: key,
          title,
          usedPercent: clampPct(b.utilization),
          resetsAt: isoFromEpochOrStr(b.resets_at),
          windowSeconds: sec,
          scope,
        });
      };
      pushBucket('five_hour', formatWindowTitle(18000, isZh), 18000);
      pushBucket('seven_day', formatWindowTitle(604800, isZh), 604800);
      pushBucket('seven_day_sonnet', isZh ? 'Sonnet 周窗口' : 'Sonnet weekly', 604800, 'Sonnet');
      pushBucket('seven_day_opus', isZh ? 'Opus 周窗口' : 'Opus weekly', 604800, 'Opus');
      return {
        planName: localAuth?.plan,
        source: 'Claude Code',
        windows,
        fetchedAt: now,
      };
    }

    case 'cursor': {
      if (!stored) throw new Error(t(isZh, PROVIDER_MAP.cursor.setupHintEn, PROVIDER_MAP.cursor.setupHintZh));
      const cookie = stored.toLowerCase().includes('workoscursorsessiontoken=')
        ? stored
        : `WorkosCursorSessionToken=${stored}`;
      const headers = { Accept: 'application/json', Cookie: cookie };
      const res = await httpRequest('https://cursor.com/api/usage-summary', { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const resetsAt = isoFromEpochOrStr(body.billingCycleEnd);
      const windows: UsageWindow[] = [];
      const plan = body.individualUsage?.plan;
      if (plan) {
        const total = plan.breakdown?.total ?? plan.limit;
        const pct = clampPct(plan.totalPercentUsed ?? (total > 0 && plan.used != null ? (plan.used / total) * 100 : undefined));
        let detail: string | undefined;
        if (total > 0 && pct !== undefined) {
          const spent = Math.round((pct / 100) * total);
          detail = `$${(spent / 100).toFixed(2)} / $${(total / 100).toFixed(2)}`;
        }
        windows.push({
          id: 'monthly-plan',
          title: t(isZh, 'Monthly plan', '月度套餐'),
          usedPercent: pct,
          detail,
          resetsAt,
          windowSeconds: 2592000,
        });
        if (typeof plan.apiPercentUsed === 'number') {
          windows.push({
            id: 'named-models',
            title: t(isZh, 'Named models', '指定模型'),
            scope: t(isZh, 'Named models', '指定模型'),
            usedPercent: clampPct(plan.apiPercentUsed),
            resetsAt,
            windowSeconds: 2592000,
          });
        }
      }
      const onDemand = body.individualUsage?.onDemand;
      if (onDemand?.limit > 0) {
        const used = onDemand.used ?? Math.max(onDemand.limit - (onDemand.remaining ?? 0), 0);
        windows.push({
          id: 'on-demand',
          title: t(isZh, 'On-demand', '按量付费'),
          usedPercent: clampPct((used / onDemand.limit) * 100),
          detail: `$${(used / 100).toFixed(2)} / $${(onDemand.limit / 100).toFixed(2)}`,
          resetsAt,
        });
      }
      return {
        planName: body.membershipType ? String(body.membershipType).replace(/_/g, ' ') : undefined,
        windows,
        fetchedAt: now,
      };
    }

    case 'deepseek': {
      if (!stored) throw new Error(t(isZh, PROVIDER_MAP.deepseek.setupHintEn, PROVIDER_MAP.deepseek.setupHintZh));
      const key = stored.replace(/^bearer\s+/i, '').trim();
      const res = await httpRequest('https://api.deepseek.com/user/balance', {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const infos = Array.isArray(body.balance_infos) ? body.balance_infos : [];
      const balances = infos.map((info: any) => ({
        currency: String(info.currency || 'CNY').toUpperCase(),
        total: Number(info.total_balance ?? 0),
        paid: Number(info.topped_up_balance ?? 0),
        granted: Number(info.granted_balance ?? 0) || undefined,
      }));
      if (balances.length === 0) balances.push({ currency: 'CNY', total: 0 });
      const windows: UsageWindow[] = balances.map((b: any) => ({
        id: `balance-${b.currency}`,
        title: balances.length > 1 ? `${t(isZh, 'Balance', '余额')} · ${b.currency}` : t(isZh, 'Balance', '余额'),
        detail: `${t(isZh, 'Balance', '余额')} ${formatNativeAmount(b.total, b.currency)}`,
      }));
      return {
        planName: t(isZh, 'Pay as you go', '按量付费'),
        windows,
        balance: {
          balances,
          canCallAPI: body.is_available,
          representedWindowIDs: windows.map((w) => w.id),
        },
        fetchedAt: now,
      };
    }

    case 'copilot': {
      const token = stored || local.readCopilotToken();
      if (!token) throw new Error(t(isZh, PROVIDER_MAP.copilot.setupHintEn, PROVIDER_MAP.copilot.setupHintZh));
      const res = await httpRequest('https://api.github.com/copilot_internal/user', {
        headers: {
          Authorization: `token ${token}`,
          Accept: 'application/json',
          'Editor-Version': 'vscode/1.96.2',
          'Editor-Plugin-Version': 'copilot-chat/0.26.7',
          'User-Agent': 'GitHubCopilotChat/0.26.7',
          'X-Github-Api-Version': '2025-04-01',
        },
      });
      if (res.status === 404) throw new Error(t(isZh, 'This GitHub account has no Copilot.', '这个 GitHub 账号没有 Copilot。'));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const resetsAt = isoFromEpochOrStr(body.quota_reset_date_utc ?? body.quota_reset_date);
      const snapshots = body.quota_snapshots ?? {};
      const titles: Record<string, string> = {
        premium_interactions: t(isZh, 'Premium requests', '高级请求'),
        chat: t(isZh, 'Chat', '聊天'),
        completions: t(isZh, 'Completions', '代码补全'),
      };
      const windows: UsageWindow[] = [];
      for (const k of ['premium_interactions', 'chat', 'completions']) {
        const s = snapshots[k];
        if (!s || s.unlimited === true) continue;
        const ent = Number(s.entitlement ?? 0);
        const rem = typeof s.remaining === 'number' ? s.remaining : undefined;
        const pctRem = typeof s.percent_remaining === 'number' ? s.percent_remaining : ent > 0 && rem !== undefined ? (rem / ent) * 100 : undefined;
        if (pctRem === undefined) continue;
        windows.push({
          id: k,
          title: titles[k],
          usedPercent: clampPct(100 - pctRem),
          detail: rem !== undefined ? t(isZh, `${Math.round(rem)} of ${Math.round(ent)} left`, `剩余 ${Math.round(rem)} / ${Math.round(ent)}`) : undefined,
          resetsAt,
          windowSeconds: 2592000,
        });
      }
      return {
        planName: body.copilot_plan ? String(body.copilot_plan).replace(/_/g, ' ') : 'Copilot',
        account: body.login,
        windows,
        fetchedAt: now,
      };
    }

    case 'openrouter': {
      if (!stored) throw new Error(t(isZh, PROVIDER_MAP.openrouter.setupHintEn, PROVIDER_MAP.openrouter.setupHintZh));
      const res = await httpRequest('https://openrouter.ai/api/v1/credits', {
        headers: { Authorization: `Bearer ${stored}`, Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const total = Number(body.data?.total_credits ?? 0);
      const used = Number(body.data?.total_usage ?? 0);
      const left = Math.max(0, total - used);
      const windows: UsageWindow[] = [
        {
          id: 'credits',
          title: t(isZh, 'Credits', '余额'),
          usedPercent: total > 0 ? clampPct((used / total) * 100) : undefined,
          detail: `$${left.toFixed(2)} / $${total.toFixed(2)}`,
        },
      ];
      return {
        planName: t(isZh, 'Credits', '额度余额'),
        windows,
        balance: {
          balances: [{ currency: 'USD', total: left, paid: total }],
          representedWindowIDs: ['credits'],
        },
        fetchedAt: now,
      };
    }

    case 'siliconflow': {
      if (!stored) throw new Error(t(isZh, PROVIDER_MAP.siliconflow.setupHintEn, PROVIDER_MAP.siliconflow.setupHintZh));
      const headers: Record<string, string> = stored.includes('=')
        ? { Cookie: stored, Accept: 'application/json' }
        : { Authorization: `Bearer ${stored}`, Accept: 'application/json' };
      const res = await httpRequest('https://api.siliconflow.cn/v1/user/info', { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const total = Number(body.data?.totalBalance ?? body.data?.balance ?? 0);
      const charge = Number(body.data?.chargeBalance ?? 0);
      const gift = Math.max(0, total - charge);
      const windows: UsageWindow[] = [
        { id: 'balance', title: t(isZh, 'Balance', '余额'), detail: `${t(isZh, 'Balance', '余额')} ¥${total.toFixed(2)}` },
      ];
      return {
        planName: t(isZh, 'Pay as you go', '按量付费'),
        account: body.data?.email || body.data?.name,
        windows,
        balance: {
          balances: [{ currency: 'CNY', total, paid: charge, granted: gift > 0 ? gift : undefined }],
          representedWindowIDs: ['balance'],
        },
        fetchedAt: now,
      };
    }

    case 'opencode-go': {
      const cred = stored || local.readOpenCodeKey();
      if (!cred) throw new Error(t(isZh, PROVIDER_MAP['opencode-go'].setupHintEn, PROVIDER_MAP['opencode-go'].setupHintZh));
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (cred.includes('=')) headers.Cookie = cred;
      else headers.Authorization = `Bearer ${cred}`;
      const res = await httpRequest('https://opencode.ai/zen/go/v1/usage', { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const root = res.json<any>();
      const container = root.usage ?? root;
      const windows: UsageWindow[] = [];
      const parseBucket = (keys: string[], title: string, sec?: number) => {
        for (const k of keys) {
          const d = container[k];
          if (!d) continue;
          const pct = clampPct(d.percent ?? d.percentUsed ?? d.usage_percent ?? d.used_percent);
          const resetsAt =
            isoFromEpochOrStr(d.resetsAt ?? d.reset_at) ??
            (typeof d.resetInSec === 'number' ? new Date(Date.now() + d.resetInSec * 1000).toISOString() : undefined);
          windows.push({ id: k, title, usedPercent: pct, resetsAt, windowSeconds: sec });
          return;
        }
      };
      parseBucket(['rolling', 'rollingUsage', 'rolling_usage'], t(isZh, 'Rolling window', '滚动窗口'), 18000);
      parseBucket(['weekly', 'weeklyUsage', 'weekly_usage'], formatWindowTitle(604800, isZh), 604800);
      parseBucket(['monthly', 'monthlyUsage', 'monthly_usage'], formatWindowTitle(2592000, isZh), 2592000);
      return { windows, fetchedAt: now };
    }

    case 'minimax': {
      const localAuth = local.readMiniMaxAuth();
      const cred = stored || localAuth?.accessToken;
      if (!cred) throw new Error(t(isZh, PROVIDER_MAP.minimax.setupHintEn, PROVIDER_MAP.minimax.setupHintZh));
      const host = localAuth?.region === 'china' ? 'https://api.minimaxi.com' : 'https://api.minimax.io';
      const headers: Record<string, string> = { Accept: 'application/json', 'MM-API-Source': 'QuotaBar' };
      if (cred.includes('=')) headers.Cookie = cred;
      else headers.Authorization = `Bearer ${cred}`;
      const res = await httpRequest(`${host}/v1/api/openplatform/coding_plan/remains`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const list = body.model_remains ?? [];
      const windows: UsageWindow[] = list.slice(0, 4).map((m: any, idx: number) => {
        const total = Number(m.current_interval_total_count ?? 0);
        const rem = Number(m.current_interval_usage_count ?? 0);
        const pct = total > 0 ? clampPct(((total - rem) / total) * 100) : undefined;
        return {
          id: m.model_name || `w-${idx}`,
          title: m.model_name || t(isZh, '5-hour window', '5 小时窗口'),
          usedPercent: pct,
          detail: total > 0 ? `${Math.round(total - rem)} / ${Math.round(total)}` : undefined,
          resetsAt: isoFromEpochOrStr(m.end_time),
          windowSeconds: 18000,
        };
      });
      return { windows, fetchedAt: now };
    }

    case 'manus': {
      if (!stored) throw new Error(t(isZh, PROVIDER_MAP.manus.setupHintEn, PROVIDER_MAP.manus.setupHintZh));
      const res = await httpRequest('https://api.manus.im/user.v1.UserService/GetAvailableCredits', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stored}`,
          Origin: 'https://manus.im',
          Referer: 'https://manus.im/',
          'Connect-Protocol-Version': '1',
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const windows: UsageWindow[] = [];
      if (body.maxRefreshCredits > 0 && body.refreshCredits != null) {
        windows.push({
          id: 'daily-credits',
          title: t(isZh, 'Daily credits', '每日额度'),
          usedPercent: clampPct((1 - body.refreshCredits / body.maxRefreshCredits) * 100),
          detail: t(
            isZh,
            `${Math.round(body.refreshCredits)} / ${Math.round(body.maxRefreshCredits)} credits`,
            `${Math.round(body.refreshCredits)} / ${Math.round(body.maxRefreshCredits)} 点`
          ),
          resetsAt: isoFromEpochOrStr(body.nextRefreshTime),
          windowSeconds: 86400,
        });
      }
      if (body.totalCredits != null) {
        windows.push({
          id: 'total-balance',
          title: t(isZh, 'Total balance', '总余额'),
          detail: `${Math.round(body.totalCredits)} ${t(isZh, 'credits', '点')}`,
        });
      }
      return { windows, fetchedAt: now };
    }

    case 'zai':
    case 'zhipu': {
      const key = stored || (id === 'zai' ? local.readZaiAuth() : null);
      if (!key) throw new Error(t(isZh, PROVIDER_MAP[id].setupHintEn, PROVIDER_MAP[id].setupHintZh));
      const host = id === 'zhipu' ? 'https://open.bigmodel.cn' : 'https://api.z.ai';
      const res = await httpRequest(`${host}/api/monitor/usage/quota/limit`, {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = res.json<any>();
      const limits = body.data?.limits ?? body.limits ?? [];
      const windows: UsageWindow[] = limits.map((item: any, idx: number) => ({
        id: item.type || `limit-${idx}`,
        title: item.type === 'TOKENS_LIMIT' ? formatWindowTitle(18000, isZh) : item.type || t(isZh, 'Quota', '额度'),
        usedPercent: clampPct(item.percentage),
        resetsAt: isoFromEpochOrStr(item.nextResetTime),
        windowSeconds: item.type === 'TOKENS_LIMIT' ? 18000 : undefined,
      }));
      return { planName: 'Coding Plan', windows, fetchedAt: now };
    }

    case 'kimi': {
      const localAuth = local.readKimiAuth();
      const key = stored || localAuth?.token;
      if (!key) throw new Error(t(isZh, PROVIDER_MAP.kimi.setupHintEn, PROVIDER_MAP.kimi.setupHintZh));
      const hosts = localAuth?.edition === 'global'
        ? ['https://api.kimi.ai/coding/v1/usages', 'https://api.kimi.com/coding/v1/usages']
        : ['https://api.kimi.com/coding/v1/usages', 'https://api.kimi.ai/coding/v1/usages'];
      let lastErr = 'Unauthorized';
      for (const url of hosts) {
        const res = await httpRequest(url, {
          headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
        });
        if (res.status === 401) {
          lastErr = 'HTTP 401';
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = res.json<any>();
        const windows: UsageWindow[] = [];
        const addLimit = (item: any, fallbackTitle: string, sec?: number) => {
          if (!item) return;
          const lim = Number(item.limit ?? 0);
          const rem = Number(item.remaining ?? 0);
          const pct = lim > 0 ? clampPct(((lim - rem) / lim) * 100) : clampPct(item.used_percent);
          windows.push({
            id: item.name || fallbackTitle,
            title: fallbackTitle,
            usedPercent: pct,
            resetsAt: isoFromEpochOrStr(item.resetTime ?? item.reset_at),
            windowSeconds: sec,
          });
        };
        if (body.usage) addLimit(body.usage, formatWindowTitle(604800, isZh), 604800);
        for (const l of body.limits ?? []) {
          const sec = (l.window?.duration ?? 5) * 3600;
          addLimit(l.detail ?? l, formatWindowTitle(sec, isZh), sec);
        }
        return {
          planName: body.planName || 'Kimi Code',
          edition: url.includes('kimi.ai') ? t(isZh, 'Global', '国际版') : t(isZh, 'China', '国内版'),
          windows,
          fetchedAt: now,
        };
      }
      throw new Error(lastErr);
    }

    case 'antigravity': {
      return fetchAntigravityLive(isZh);
    }

    case 'volcengine': {
      const out = local.runArkCliUsage();
      if (!out) throw new Error(t(isZh, PROVIDER_MAP.volcengine.setupHintEn, PROVIDER_MAP.volcengine.setupHintZh));
      const root = JSON.parse(out);
      const windows: UsageWindow[] = [];
      for (const item of root.items ?? []) {
        if (item.subscribed === false) continue;
        for (const p of item.periods ?? []) {
          const label = String(p.label ?? '').toLowerCase();
          const sec = label.includes('week') ? 604800 : label.includes('month') ? 2592000 : 18000;
          const rawPct = Number(p.percent ?? 0);
          windows.push({
            id: `${item.product}-${sec}`,
            title: formatWindowTitle(sec, isZh),
            usedPercent: clampPct(rawPct <= 1 && rawPct > 0 ? rawPct * 100 : rawPct),
            resetsAt: isoFromEpochOrStr(p.reset_at),
            windowSeconds: sec,
          });
        }
      }
      return { planName: 'Coding Plan', windows, fetchedAt: now };
    }

    default: {
      const meta = PROVIDER_MAP[id];
      if (!stored) {
        throw new Error(t(isZh, meta.setupHintEn, meta.setupHintZh));
      }
      throw new Error(
        t(
          isZh,
          `${meta.nameEn} credential saved. Live endpoint polling requires an active session cookie/key verified for this account.`,
          `${meta.nameZh} 凭据已保存。请确认账号套餐与 Cookie/Key 有效，或点击“测试连接”检查返回。`
        )
      );
    }
  }
}
