import type {
  CostSummary,
  DailyCost,
  ModelSpend,
  ProviderID,
  ServiceStatus,
  SpendBreakdown,
  SpendPeriod,
  UsageSnapshot,
} from '../../shared/types';

function futureIso(hoursFromNow: number): string {
  return new Date(Date.now() + hoursFromNow * 3600 * 1000).toISOString();
}

export function buildDemoSnapshots(isZh: boolean): Partial<Record<ProviderID, UsageSnapshot>> {
  const now = new Date().toISOString();
  return {
    claude: {
      planName: 'Max 20x',
      account: 'dev@quotabar.app',
      source: 'Claude Code',
      fetchedAt: now,
      windows: [
        {
          id: '5h',
          title: isZh ? '5 小时窗口' : '5-hour window',
          usedPercent: 64,
          resetsAt: futureIso(2.4),
          windowSeconds: 18000,
          isActive: true,
        },
        {
          id: '7d',
          title: isZh ? '周窗口' : 'Weekly window',
          usedPercent: 42,
          resetsAt: futureIso(88),
          windowSeconds: 604800,
        },
        {
          id: 'sonnet-7d',
          title: isZh ? 'Sonnet 周窗口' : 'Sonnet weekly',
          scope: 'Sonnet',
          usedPercent: 28,
          resetsAt: futureIso(88),
          windowSeconds: 604800,
        },
      ],
      resetCredits: {
        available: 1,
        totalEarned: 2,
        credits: [
          {
            id: 'rc-1',
            title: isZh ? '完整限额重置' : 'Full reset (5h + Weekly)',
            expiresAt: futureIso(24 * 12),
          },
        ],
      },
    },
    codex: {
      planName: 'Pro 200',
      account: 'dev@quotabar.app',
      source: 'Codex CLI',
      fetchedAt: now,
      windows: [
        {
          id: '5h',
          title: isZh ? '5 小时窗口' : '5-hour window',
          usedPercent: 83,
          resetsAt: futureIso(1.6),
          windowSeconds: 18000,
          isActive: true,
        },
        {
          id: '7d',
          title: isZh ? '周窗口' : 'Weekly window',
          usedPercent: 57,
          resetsAt: futureIso(112),
          windowSeconds: 604800,
        },
        {
          id: 'reserve',
          title: isZh ? '备用 · Luna' : 'Reserve · Luna',
          label: isZh ? '备用 · Luna' : 'Reserve · Luna',
          usedPercent: 12,
          resetsAt: futureIso(112),
          windowSeconds: 604800,
          extra: true,
        },
      ],
    },
    cursor: {
      planName: 'Pro Plus',
      account: 'dev@quotabar.app',
      fetchedAt: now,
      windows: [
        {
          id: 'monthly',
          title: isZh ? '月度套餐' : 'Monthly plan',
          usedPercent: 49,
          detail: '$29.40 / $60.00',
          resetsAt: futureIso(24 * 11),
          windowSeconds: 2592000,
          isActive: true,
        },
        {
          id: 'named',
          title: isZh ? '指定模型' : 'Named models',
          scope: isZh ? '指定模型' : 'Named models',
          usedPercent: 72,
          resetsAt: futureIso(24 * 11),
          windowSeconds: 2592000,
        },
      ],
    },
    antigravity: {
      planName: 'Google AI Pro',
      account: 'dev@gmail.com',
      fetchedAt: now,
      windows: [
        {
          id: 'gemini-5h',
          title: 'Gemini',
          scope: 'Gemini',
          usedPercent: 31,
          resetsAt: futureIso(3.2),
          windowSeconds: 18000,
          isActive: true,
        },
        {
          id: 'claude-gpt-5h',
          title: 'Claude and GPT',
          scope: 'Claude and GPT',
          usedPercent: 55,
          resetsAt: futureIso(3.2),
          windowSeconds: 18000,
        },
      ],
    },
    deepseek: {
      planName: isZh ? '按量付费' : 'Pay as you go',
      fetchedAt: now,
      windows: [
        {
          id: 'balance',
          title: isZh ? '余额' : 'Balance',
          detail: isZh ? '余额 ¥148.60 · 充值 ¥138.60 + 赠送 ¥10.00' : 'Balance ¥148.60 · ¥138.60 paid + ¥10.00 granted',
        },
      ],
      balance: {
        balances: [{ currency: 'CNY', total: 148.6, paid: 138.6, granted: 10.0 }],
        canCallAPI: true,
        representedWindowIDs: ['balance'],
        todaySpend: 6.4,
        last7Spend: 38.2,
        last30Spend: 124.5,
      },
    },
    kimi: {
      planName: 'Allegro',
      edition: isZh ? '国内版' : 'China',
      fetchedAt: now,
      windows: [
        {
          id: '5h',
          title: isZh ? '5 小时窗口' : '5-hour window',
          usedPercent: 22,
          resetsAt: futureIso(4.1),
          windowSeconds: 18000,
        },
        {
          id: '7d',
          title: isZh ? '周窗口' : 'Weekly window',
          usedPercent: 38,
          resetsAt: futureIso(96),
          windowSeconds: 604800,
        },
      ],
    },
    copilot: {
      planName: 'Pro',
      account: 'github-user',
      fetchedAt: now,
      windows: [
        {
          id: 'premium',
          title: isZh ? '高级请求' : 'Premium requests',
          usedPercent: 34,
          detail: isZh ? '剩余 198 / 300' : '198 of 300 left',
          resetsAt: futureIso(24 * 14),
          windowSeconds: 2592000,
        },
      ],
    },
  };
}

export function buildDemoServiceStatus(isZh: boolean): Partial<Record<ProviderID, ServiceStatus>> {
  const now = new Date().toISOString();
  const makeUptime = (minorDays: number[]) =>
    Array.from({ length: 30 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (29 - i));
      const isMinor = minorDays.includes(i);
      return {
        date: d.toISOString().slice(0, 10),
        level: isMinor ? ('minor' as const) : ('operational' as const),
        events: isMinor ? ['Elevated API latency'] : [],
        downtimeSeconds: isMinor ? 1400 : 0,
      };
    });

  return {
    claude: {
      level: 'operational',
      description: isZh ? 'Claude Code、Claude API 服务正常' : 'Claude Code, Claude API: service OK',
      pageURL: 'https://status.claude.com',
      checkedAt: now,
      focus: ['Claude Code', 'Claude API'],
      elsewhere: [],
      components: [
        { id: 'c1', name: 'Claude Code', level: 'operational' },
        { id: 'c2', name: 'Claude API', level: 'operational' },
        { id: 'c3', name: 'claude.ai', level: 'operational' },
      ],
      uptime: makeUptime([11, 22]),
    },
    codex: {
      level: 'operational',
      description: isZh ? 'CLI、Codex API 服务正常' : 'CLI, Codex API: service OK',
      pageURL: 'https://status.openai.com',
      checkedAt: now,
      focus: ['CLI', 'Codex API'],
      elsewhere: [],
      components: [
        { id: 'o1', name: 'Codex CLI', level: 'operational' },
        { id: 'o2', name: 'Codex API', level: 'operational' },
      ],
      uptime: makeUptime([17]),
    },
    cursor: {
      level: 'operational',
      description: isZh ? 'IDE、Cloud Agents 服务正常' : 'IDE, Cloud Agents: service OK',
      pageURL: 'https://status.cursor.com',
      checkedAt: now,
      focus: ['IDE', 'Cloud Agents'],
      elsewhere: [],
      components: [
        { id: 'u1', name: 'IDE', level: 'operational' },
        { id: 'u2', name: 'Cloud Agents', level: 'operational' },
      ],
      uptime: makeUptime([]),
    },
    antigravity: {
      level: 'operational',
      description: isZh ? 'Gemini 没有未结束的事件' : 'No open incidents for Gemini',
      pageURL: 'https://status.cloud.google.com',
      checkedAt: now,
      focus: ['Gemini'],
      elsewhere: [],
      components: [{ id: 'g1', name: 'Gemini API', level: 'operational' }],
      uptime: makeUptime([]),
    },
    deepseek: {
      level: 'operational',
      description: isZh ? 'API Service 服务正常' : 'API Service: service OK',
      pageURL: 'https://status.deepseek.com',
      checkedAt: now,
      focus: ['API Service'],
      elsewhere: [],
      components: [{ id: 'd1', name: 'API Service', level: 'operational' }],
      uptime: makeUptime([6]),
    },
  };
}

/** Deterministic realistic 365-day CostSummary for demo mode */
export function buildDemoCostSummary(): CostSummary {
  const daily: DailyCost[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let seed = 421337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let offset = 364; offset >= 0; offset--) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const key = d.toISOString().slice(0, 10);
    const dow = d.getDay();
    const activeProb = offset < 60 ? (dow === 0 || dow === 6 ? 0.65 : 0.94) : dow === 0 || dow === 6 ? 0.38 : 0.78;
    const isToday = offset === 0;
    const isYesterday = offset === 1;

    if (!isToday && !isYesterday && rand() > activeProb) {
      daily.push({ day: key, usd: 0, tokens: 0, billableTokens: 0, bySource: {}, usdBySource: {}, byModel: {} });
      continue;
    }

    const scale = isToday ? 1.15 : isYesterday ? 1.35 : 0.4 + rand() * 1.9;
    const claudeTok = Math.round(scale * (18_000_000 + rand() * 35_000_000));
    const codexTok = Math.round(scale * (10_000_000 + rand() * 24_000_000));
    const openTok = rand() > 0.45 ? Math.round(scale * (3_000_000 + rand() * 8_000_000)) : 0;

    const claudeUsd = +(claudeTok * 0.00000048).toFixed(2);
    const codexUsd = +(codexTok * 0.00000032).toFixed(2);
    const openUsd = +(openTok * 0.00000025).toFixed(2);

    const tokens = claudeTok + codexTok + openTok;
    const billableTokens = Math.round(tokens * 0.14);
    const usd = +(claudeUsd + codexUsd + openUsd).toFixed(2);

    const bySource: DailyCost['bySource'] = { claudeCode: claudeTok, codexCLI: codexTok };
    const usdBySource: DailyCost['usdBySource'] = { claudeCode: claudeUsd, codexCLI: codexUsd };
    if (openTok > 0) {
      bySource.openCode = openTok;
      usdBySource.openCode = openUsd;
    }

    const byModel: DailyCost['byModel'] = {
      'claude-opus-4-6': { tokens: Math.round(claudeTok * 0.62), usd: +(claudeUsd * 0.72).toFixed(2), source: 'claudeCode' },
      'claude-sonnet-4-6': { tokens: Math.round(claudeTok * 0.38), usd: +(claudeUsd * 0.28).toFixed(2), source: 'claudeCode' },
      'gpt-5.3-codex': { tokens: codexTok, usd: codexUsd, source: 'codexCLI' },
    };
    if (openTok > 0) {
      byModel['deepseek-v3.2'] = { tokens: openTok, usd: openUsd, source: 'openCode' };
    }

    daily.push({ day: key, usd, tokens, billableTokens, bySource, usdBySource, byModel });
  }

  const aggregate = (slice: DailyCost[]): SpendBreakdown => {
    const bySource: SpendBreakdown['bySource'] = {};
    const tokensBySource: SpendBreakdown['tokensBySource'] = {};
    const billableBySource: SpendBreakdown['billableBySource'] = {};
    const modelMap = new Map<string, ModelSpend>();
    let usd = 0;
    let tokens = 0;
    let billableTokens = 0;

    for (const d of slice) {
      usd += d.usd;
      tokens += d.tokens;
      billableTokens += d.billableTokens;
      for (const [src, val] of Object.entries(d.usdBySource)) {
        const s = src as keyof typeof bySource;
        bySource[s] = (bySource[s] ?? 0) + (val ?? 0);
      }
      for (const [src, val] of Object.entries(d.bySource)) {
        const s = src as keyof typeof tokensBySource;
        tokensBySource[s] = (tokensBySource[s] ?? 0) + (val ?? 0);
        billableBySource[s] = (billableBySource[s] ?? 0) + Math.round((val ?? 0) * 0.14);
      }
      for (const [model, entry] of Object.entries(d.byModel)) {
        const cur = modelMap.get(model) ?? { model, source: entry.source, usd: 0, tokens: 0, billableTokens: 0 };
        cur.usd += entry.usd;
        cur.tokens += entry.tokens;
        cur.billableTokens += Math.round(entry.tokens * 0.14);
        modelMap.set(model, cur);
      }
    }

    const models = Array.from(modelMap.values()).sort((a, b) => b.usd - a.usd);
    return { usd: +usd.toFixed(2), tokens, billableTokens, bySource, tokensBySource, billableBySource, models };
  };

  const todaySlice = daily.slice(-1);
  const yesterdaySlice = daily.slice(-2, -1);
  const windowSlice = daily.slice(-30);

  const periods: Record<SpendPeriod, SpendBreakdown> = {
    today: aggregate(todaySlice),
    yesterday: aggregate(yesterdaySlice),
    window: aggregate(windowSlice),
  };

  return {
    todayUSD: periods.today.usd,
    todayTokens: periods.today.tokens,
    windowUSD: periods.window.usd,
    windowTokens: periods.window.tokens,
    windowDays: 30,
    topModel: periods.window.models[0]?.model,
    deduplicated: 1428,
    daily,
    periods,
    scannedAt: new Date().toISOString(),
  };
}
