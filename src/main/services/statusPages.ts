import { t } from '../../shared/format';
import type { ProviderID, ServiceComponent, ServiceStatus, ServiceStatusLevel } from '../../shared/types';
import { httpRequest } from './httpClient';

type FeedSpec =
  | { kind: 'statuspage'; api: string; page: string; focus: string[] }
  | { kind: 'googleCloud'; product: string; page: string };

const FEEDS: Partial<Record<ProviderID, FeedSpec>> = {
  claude: { kind: 'statuspage', api: 'https://status.claude.com', page: 'https://status.claude.com', focus: ['Claude Code', 'Claude API'] },
  'claude-platform': { kind: 'statuspage', api: 'https://status.claude.com', page: 'https://status.claude.com', focus: ['Claude API'] },
  codex: { kind: 'statuspage', api: 'https://status.openai.com', page: 'https://status.openai.com', focus: ['CLI', 'Codex API', 'Codex'] },
  openai: { kind: 'statuspage', api: 'https://status.openai.com', page: 'https://status.openai.com', focus: ['API'] },
  cursor: { kind: 'statuspage', api: 'https://status.cursor.com', page: 'https://status.cursor.com', focus: ['IDE', 'CLI', 'Cloud Agents'] },
  manus: { kind: 'statuspage', api: 'https://status.manus.im', page: 'https://status.manus.im', focus: [] },
  minimax: { kind: 'statuspage', api: 'https://status.minimax.io', page: 'https://status.minimax.io', focus: ['Large Language Models'] },
  kimi: { kind: 'statuspage', api: 'https://status.moonshot.cn', page: 'https://status.moonshot.cn', focus: ['Open API', 'API Service'] },
  deepseek: { kind: 'statuspage', api: 'https://deepseek.statuspage.io', page: 'https://status.deepseek.com', focus: ['API Service'] },
  antigravity: { kind: 'googleCloud', product: 'Gemini', page: 'https://status.cloud.google.com' },
  copilot: { kind: 'statuspage', api: 'https://www.githubstatus.com', page: 'https://www.githubstatus.com', focus: ['Copilot'] },
  windsurf: { kind: 'statuspage', api: 'https://status.windsurf.com', page: 'https://status.windsurf.com', focus: ['Cascade', 'Windsurf Tab'] },
};

function mapComponentStatus(s?: string): ServiceStatusLevel {
  switch ((s || '').toLowerCase()) {
    case 'operational':
      return 'operational';
    case 'degraded_performance':
      return 'minor';
    case 'partial_outage':
      return 'major';
    case 'major_outage':
      return 'critical';
    case 'under_maintenance':
      return 'maintenance';
    default:
      return 'operational';
  }
}

function rankLevel(l: ServiceStatusLevel): number {
  return { operational: 0, maintenance: 1, minor: 2, major: 3, critical: 4 }[l];
}

export async function fetchServiceStatus(id: ProviderID, isZh: boolean): Promise<ServiceStatus | null> {
  const feed = FEEDS[id];
  if (!feed) return null;
  const now = new Date().toISOString();

  try {
    if (feed.kind === 'googleCloud') {
      const res = await httpRequest('https://status.cloud.google.com/incidents.json', { timeoutMs: 8000 });
      if (!res.ok) return null;
      const incidents = res.json<any[]>();
      const open = incidents.filter(
        (inc) =>
          !inc.end &&
          Array.isArray(inc.affected_products) &&
          inc.affected_products.some((p: any) => String(p.title || '').toLowerCase().includes(feed.product.toLowerCase()))
      );
      if (open.length === 0) {
        return {
          level: 'operational',
          description: t(isZh, `No open incidents for ${feed.product}`, `${feed.product} 没有未结束的事件`),
          pageURL: feed.page,
          checkedAt: now,
          components: [{ id: 'gemini', name: feed.product, level: 'operational' }],
          focus: [feed.product],
          elsewhere: [],
        };
      }
      const worst = open[0];
      const level: ServiceStatusLevel = worst.status_impact === 'SERVICE_OUTAGE' ? 'major' : 'minor';
      return {
        level,
        description: worst.external_desc || t(isZh, 'Active incident', '正在发生事件'),
        pageURL: feed.page,
        checkedAt: now,
        components: [{ id: 'gemini', name: feed.product, level }],
        focus: [feed.product],
        elsewhere: [],
      };
    }

    const res = await httpRequest(`${feed.api}/api/v2/summary.json`, { timeoutMs: 8000 });
    if (!res.ok) return null;
    const summary = res.json<any>();
    const rawComponents = (summary.components ?? []).filter((c: any) => !c.group);
    const components: ServiceComponent[] = rawComponents.map((c: any) => ({
      id: String(c.id),
      name: String(c.name || '').trim(),
      level: mapComponentStatus(c.status),
    }));

    const focusMatched =
      feed.focus.length > 0
        ? components.filter((c) => feed.focus.some((f) => c.name.toLowerCase().includes(f.toLowerCase())))
        : [];

    let level: ServiceStatusLevel = 'operational';
    if (focusMatched.length > 0) {
      for (const c of focusMatched) {
        if (rankLevel(c.level) > rankLevel(level)) level = c.level;
      }
    } else {
      const ind = String(summary.status?.indicator || 'none').toLowerCase();
      level = ind === 'none' ? 'operational' : (ind as ServiceStatusLevel);
    }

    const label = focusMatched.map((c) => c.name).join(isZh ? '、' : ', ');
    const openIncident = summary.incidents?.[0]?.name;
    const description =
      openIncident ||
      (level === 'operational'
        ? label
          ? t(isZh, `${label}: service OK`, `${label} 服务正常`)
          : t(isZh, 'All Systems Operational', '服务正常')
        : t(isZh, 'Degraded / Outage', '服务异常'));

    return {
      level,
      description,
      pageURL: feed.page,
      checkedAt: now,
      components: components.slice(0, 12),
      focus: focusMatched.map((c) => c.name),
      elsewhere: [],
    };
  } catch {
    return null;
  }
}

export const STATUS_SUPPORTED_PROVIDERS: ProviderID[] = Object.keys(FEEDS) as ProviderID[];
