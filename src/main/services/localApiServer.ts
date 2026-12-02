import http from 'node:http';
import type { AppStateSnapshot } from '../../shared/types';

export class LocalAPIServer {
  private server: http.Server | null = null;
  private getSnapshot: () => AppStateSnapshot;

  constructor(getSnapshot: () => AppStateSnapshot) {
    this.getSnapshot = getSnapshot;
  }

  apply(enabled: boolean, port = 6736): void {
    if (enabled && !this.server) {
      this.start(port);
    } else if (!enabled && this.server) {
      this.stop();
    }
  }

  private start(port: number): void {
    const server = http.createServer((req, res) => {
      const host = (req.headers.host || '').toLowerCase();
      const allowedHost =
        host === `127.0.0.1:${port}` || host === `localhost:${port}` || host === '127.0.0.1' || host === 'localhost';
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      // Deliberately NO CORS header — matches macOS QuotaBar security policy
      if (!allowedHost) {
        res.statusCode = 403;
        res.end(JSON.stringify({ error: 'only requests addressed to 127.0.0.1 or localhost are answered' }));
        return;
      }

      const urlPath = (req.url || '/').split('?')[0];
      const state = this.getSnapshot();

      if (urlPath === '/v1/limits' || urlPath === '/v1/usage') {
        const providers = state.config.enabled.map((id) => {
          const phase = state.phases[id];
          const snap = phase && (phase.kind === 'loaded' || phase.kind === 'stale') ? phase.snapshot : undefined;
          return {
            id,
            plan: snap?.planName ?? null,
            fetchedAt: snap?.fetchedAt ?? null,
            stale: phase?.kind === 'stale',
            error: phase?.kind === 'failed' ? phase.message : phase?.kind === 'stale' ? phase.error : null,
            windows: (snap?.windows ?? []).map((w) => ({
              id: w.id,
              title: w.title,
              usedPercent: w.usedPercent ?? null,
              remainingPercent: w.usedPercent !== undefined ? Math.max(0, 100 - w.usedPercent) : null,
              detail: w.detail ?? null,
              resetsAt: w.resetsAt ?? null,
              windowSeconds: w.windowSeconds ?? null,
            })),
          };
        });
        res.statusCode = 200;
        res.end(JSON.stringify({ version: state.version, providers }, null, 2));
        return;
      }

      if (urlPath === '/v1/spend') {
        const out: Record<string, unknown> = {};
        for (const period of ['today', 'yesterday', 'window'] as const) {
          const s = state.cost.periods[period];
          out[period] = {
            usd: Math.round(s.usd * 100) / 100,
            tokens: s.tokens,
            billableTokens: s.billableTokens,
          };
        }
        res.statusCode = 200;
        res.end(JSON.stringify(out, null, 2));
        return;
      }

      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'not found', paths: ['/v1/limits', '/v1/spend'] }));
    });

    server.on('error', () => {
      this.server = null;
    });
    server.listen(port, '127.0.0.1');
    this.server = server;
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
    }
  }
}
