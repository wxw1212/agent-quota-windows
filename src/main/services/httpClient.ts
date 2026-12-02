import { net, session } from 'electron';
import type { ProxyConfig } from '../../shared/types';

export interface HttpResponse {
  status: number;
  ok: boolean;
  text: string;
  json: <T = unknown>() => T;
}

let activeProxyConfig: ProxyConfig = { mode: 'system', url: '' };

export async function applyProxyConfig(proxy: ProxyConfig): Promise<void> {
  activeProxyConfig = proxy;
  const ses = session.defaultSession;
  try {
    if (proxy.mode === 'none') {
      await ses.setProxy({ mode: 'direct' });
    } else if (proxy.mode === 'custom' && proxy.url.trim()) {
      await ses.setProxy({ proxyRules: proxy.url.trim() });
    } else {
      await ses.setProxy({ mode: 'system' });
    }
  } catch {
    // ignore proxy config failures in headless/early lifecycle
  }
}

export function getProxyConfig(): ProxyConfig {
  return activeProxyConfig;
}

export async function httpRequest(
  url: string,
  options: {
    method?: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  } = {}
): Promise<HttpResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  try {
    const res = await net.fetch(url, {
      method: options.method ?? 'GET',
      headers: {
        'User-Agent': 'QuotaBar/0.6.8 (Windows)',
        ...(options.headers ?? {}),
      },
      body: options.body,
      signal: controller.signal,
    });
    const text = await res.text();
    return {
      status: res.status,
      ok: res.status >= 200 && res.status < 300,
      text,
      json: <T = unknown>() => JSON.parse(text) as T,
    };
  } finally {
    clearTimeout(timeout);
  }
}
