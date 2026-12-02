import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { CostSource, CostSummary, DailyCost, ModelSpend, SpendBreakdown, SpendPeriod } from '../../shared/types';

interface Rates {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
}

// Exact fallback pricing table from QuotaCore/Cost.swift (most specific first)
const PRICING_TABLE: Array<[string, Rates]> = [
  ['fable', { input: 10, output: 50, cacheWrite5m: 12.5, cacheWrite1h: 20, cacheRead: 1.0 }],
  ['mythos', { input: 10, output: 50, cacheWrite5m: 12.5, cacheWrite1h: 20, cacheRead: 1.0 }],
  ['opus', { input: 5, output: 25, cacheWrite5m: 6.25, cacheWrite1h: 10, cacheRead: 0.5 }],
  ['sonnet-5', { input: 2, output: 10, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.2 }],
  ['sonnet', { input: 3, output: 15, cacheWrite5m: 3.75, cacheWrite1h: 6, cacheRead: 0.3 }],
  ['haiku', { input: 1, output: 5, cacheWrite5m: 1.25, cacheWrite1h: 2, cacheRead: 0.1 }],
  ['gpt-5', { input: 1.25, output: 10, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0.125 }],
  ['codex', { input: 1.25, output: 10, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0.125 }],
  ['o3', { input: 2, output: 8, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0.5 }],
  ['o4', { input: 1.1, output: 4.4, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0.275 }],
  ['gpt-4.1', { input: 2, output: 8, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0.5 }],
  ['gpt-4o', { input: 2.5, output: 10, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 1.25 }],
  ['gemini', { input: 1.25, output: 10, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0.31 }],
  ['deepseek', { input: 0.27, output: 1.1, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0.07 }],
];

function ratesForModel(model: string): Rates {
  const lower = model.toLowerCase();
  for (const [marker, rates] of PRICING_TABLE) {
    if (lower.includes(marker)) return rates;
  }
  return { input: 2.5, output: 10, cacheWrite5m: 3.125, cacheWrite1h: 5, cacheRead: 0.25 };
}

function walkJsonlFiles(dir: string, results: string[], depth = 0): void {
  if (depth > 6 || !fs.existsSync(dir)) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      walkJsonlFiles(full, results, depth + 1);
    } else if (e.isFile() && e.name.endsWith('.jsonl')) {
      results.push(full);
    }
  }
}

function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function scanLocalSessionLogs(): Promise<CostSummary> {
  const home = os.homedir();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cutoffMs = today.getTime() - 364 * 86400 * 1000;

  const dailyMap = new Map<string, DailyCost>();
  for (let offset = 364; offset >= 0; offset--) {
    const d = new Date(today.getTime() - offset * 86400 * 1000);
    const key = dayKey(d);
    dailyMap.set(key, {
      day: key,
      usd: 0,
      tokens: 0,
      billableTokens: 0,
      bySource: {},
      usdBySource: {},
      byModel: {},
    });
  }

  const seenClaude = new Set<string>();
  let deduplicated = 0;

  const record = (
    tsMs: number,
    source: CostSource,
    model: string,
    input: number,
    output: number,
    cacheRead: number,
    cacheWrite5m: number,
    cacheWrite1h: number
  ) => {
    if (tsMs < cutoffMs) return;
    const key = dayKey(new Date(tsMs));
    const bucket = dailyMap.get(key);
    if (!bucket) return;

    const r = ratesForModel(model);
    const usd =
      (input * r.input +
        output * r.output +
        cacheRead * r.cacheRead +
        cacheWrite5m * r.cacheWrite5m +
        cacheWrite1h * r.cacheWrite1h) /
      1_000_000;
    const billable = input + output;
    const total = billable + cacheRead + cacheWrite5m + cacheWrite1h;
    if (total <= 0) return;

    bucket.usd += usd;
    bucket.tokens += total;
    bucket.billableTokens += billable;
    bucket.bySource[source] = (bucket.bySource[source] ?? 0) + total;
    bucket.usdBySource[source] = (bucket.usdBySource[source] ?? 0) + usd;
    const m = bucket.byModel[model] ?? { tokens: 0, usd: 0, source };
    m.tokens += total;
    m.usd += usd;
    bucket.byModel[model] = m;
  };

  // 1. Scan Claude Code logs (~/.claude/projects/**/*.jsonl)
  const claudeFiles: string[] = [];
  walkJsonlFiles(path.join(home, '.claude', 'projects'), claudeFiles);
  for (const file of claudeFiles) {
    try {
      const stat = fs.statSync(file);
      if (stat.mtimeMs < cutoffMs || stat.size > 80 * 1024 * 1024) continue;
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      for (const line of lines) {
        if (!line.includes('"usage"')) continue;
        try {
          const obj = JSON.parse(line);
          const msg = obj.message ?? obj;
          const usage = msg.usage;
          if (!usage) continue;
          const msgId = msg.id;
          const reqId = obj.requestId ?? msg.requestId;
          if (msgId && reqId) {
            const dk = `${msgId}:${reqId}`;
            if (seenClaude.has(dk)) {
              deduplicated++;
              continue;
            }
            seenClaude.add(dk);
          }
          const ts = Date.parse(obj.timestamp ?? msg.timestamp ?? '') || stat.mtimeMs;
          const model = String(msg.model ?? 'claude-sonnet');
          const input = Number(usage.input_tokens ?? 0);
          const output = Number(usage.output_tokens ?? 0);
          const cacheRead = Number(usage.cache_read_input_tokens ?? 0);
          const cacheWrite5m = Number(usage.cache_creation?.ephemeral_5m_input_tokens ?? usage.cache_creation_input_tokens ?? 0);
          const cacheWrite1h = Number(usage.cache_creation?.ephemeral_1h_input_tokens ?? 0);
          record(ts, 'claudeCode', model, input, output, cacheRead, cacheWrite5m, cacheWrite1h);
        } catch {
          // skip malformed json line
        }
      }
    } catch {
      // ignore unreadable file
    }
  }

  // 2. Scan Codex CLI logs (~/.codex/sessions/**/rollout-*.jsonl)
  const codexFiles: string[] = [];
  walkJsonlFiles(path.join(home, '.codex', 'sessions'), codexFiles);
  for (const file of codexFiles) {
    try {
      const stat = fs.statSync(file);
      if (stat.mtimeMs < cutoffMs || stat.size > 80 * 1024 * 1024) continue;
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      let currentModel = 'gpt-5-codex';
      for (const line of lines) {
        if (line.includes('"model"') && line.length < 4096) {
          try {
            const obj = JSON.parse(line);
            if (typeof obj.payload?.model === 'string') currentModel = obj.payload.model;
            else if (typeof obj.model === 'string') currentModel = obj.model;
          } catch {}
        }
        if (!line.includes('token_count')) continue;
        try {
          const obj = JSON.parse(line);
          const info = obj.payload?.info?.last_token_usage ?? obj.info?.last_token_usage;
          if (!info) continue;
          const ts = Date.parse(obj.timestamp ?? '') || stat.mtimeMs;
          // Codex input_tokens INCLUDES cached_input_tokens — subtract to avoid double-charging!
          const rawInput = Number(info.input_tokens ?? 0);
          const cached = Number(info.cached_input_tokens ?? 0);
          const freshInput = Math.max(0, rawInput - cached);
          const output = Number(info.output_tokens ?? 0);
          record(ts, 'codexCLI', currentModel, freshInput, output, cached, 0, 0);
        } catch {
          // skip
        }
      }
    } catch {
      // ignore
    }
  }

  const daily = Array.from(dailyMap.values());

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
        const s = src as CostSource;
        bySource[s] = (bySource[s] ?? 0) + (val ?? 0);
      }
      for (const [src, val] of Object.entries(d.bySource)) {
        const s = src as CostSource;
        tokensBySource[s] = (tokensBySource[s] ?? 0) + (val ?? 0);
        billableBySource[s] = (billableBySource[s] ?? 0) + Math.round((val ?? 0) * (d.tokens > 0 ? d.billableTokens / d.tokens : 1));
      }
      for (const [model, entry] of Object.entries(d.byModel)) {
        const cur = modelMap.get(model) ?? { model, source: entry.source, usd: 0, tokens: 0, billableTokens: 0 };
        cur.usd += entry.usd;
        cur.tokens += entry.tokens;
        cur.billableTokens += Math.round(entry.tokens * (d.tokens > 0 ? d.billableTokens / d.tokens : 1));
        modelMap.set(model, cur);
      }
    }
    const models = Array.from(modelMap.values()).sort((a, b) => b.usd - a.usd);
    return { usd: +usd.toFixed(4), tokens, billableTokens, bySource, tokensBySource, billableBySource, models };
  };

  const periods: Record<SpendPeriod, SpendBreakdown> = {
    today: aggregate(daily.slice(-1)),
    yesterday: aggregate(daily.slice(-2, -1)),
    window: aggregate(daily.slice(-30)),
  };

  return {
    todayUSD: periods.today.usd,
    todayTokens: periods.today.tokens,
    windowUSD: periods.window.usd,
    windowTokens: periods.window.tokens,
    windowDays: 30,
    topModel: periods.window.models[0]?.model,
    deduplicated,
    daily,
    periods,
    scannedAt: new Date().toISOString(),
  };
}
