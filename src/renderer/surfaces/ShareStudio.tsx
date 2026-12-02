import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { COST_SOURCE_META } from '../../shared/providers';
import { formatCompactTokens, formatMoney, t } from '../../shared/format';
import type { AppStateSnapshot, CostSource, QuotaConfig } from '../../shared/types';

type ShareMetric = 'apiValue' | 'tokens';
type ShareRange = 'week' | 'month' | 'quarter' | 'year' | 'all';
type ShareFormat = 'feed' | 'square' | 'story';
type ShareTier = 'white' | 'black' | 'blue';

const FORMAT_SIZE: Record<ShareFormat, { w: number; h: number }> = {
  feed: { w: 540, h: 675 },
  square: { w: 540, h: 540 },
  story: { w: 540, h: 960 },
};

const TIER_STYLE: Record<ShareTier, { bg: string; fg: string; srcColors: Record<CostSource, string> }> = {
  white: {
    bg: '#f4f1ea',
    fg: '#1a2630',
    srcColors: { claudeCode: '#bf4d33', codexCLI: '#1f61c9', openCode: '#0d7366' },
  },
  black: {
    bg: '#090b0d',
    fg: '#f7f5e8',
    srcColors: { claudeCode: '#f5916b', codexCLI: '#85ccfa', openCode: '#73e6cc' },
  },
  blue: {
    bg: '#0e2bc9',
    fg: '#f7f5e8',
    srcColors: { claudeCode: '#f5916b', codexCLI: '#85ccfa', openCode: '#73e6cc' },
  },
};

export function ShareStudio({
  state,
  isZh,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const [metric, setMetric] = useState<ShareMetric>('apiValue');
  const [range, setRange] = useState<ShareRange>('month');
  const [format, setFormat] = useState<ShareFormat>('feed');
  const [signature, setSignature] = useState(state.config.shareSignature);
  const [showSig, setShowSig] = useState(state.config.shareShowsSignature);
  const [notice, setNotice] = useState<string | null>(null);

  const summary = useMemo(() => {
    const all = state.cost.daily;
    const count =
      range === 'week' ? 7 : range === 'month' ? 30 : range === 'quarter' ? 90 : all.length;
    const slice = all.slice(-count);
    let usd = 0;
    let tokens = 0;
    let activeDays = 0;
    const bySource: Record<CostSource, { usd: number; tokens: number }> = {
      claudeCode: { usd: 0, tokens: 0 },
      codexCLI: { usd: 0, tokens: 0 },
      openCode: { usd: 0, tokens: 0 },
    };
    const modelMap = new Map<string, number>();
    const cumulative: number[] = [];

    for (const d of slice) {
      usd += d.usd;
      tokens += d.tokens;
      if (d.tokens > 0) activeDays++;
      cumulative.push(metric === 'apiValue' ? usd : tokens);
      for (const s of ['claudeCode', 'codexCLI', 'openCode'] as CostSource[]) {
        bySource[s].usd += d.usdBySource[s] ?? 0;
        bySource[s].tokens += d.bySource[s] ?? 0;
      }
      for (const [m, info] of Object.entries(d.byModel)) {
        modelMap.set(m, (modelMap.get(m) ?? 0) + info.tokens);
      }
    }

    const sources = (['claudeCode', 'codexCLI', 'openCode'] as CostSource[])
      .map((source) => ({ source, ...bySource[source] }))
      .filter((x) => x.tokens > 0 || x.usd > 0)
      .sort((a, b) => (metric === 'apiValue' ? b.usd - a.usd : b.tokens - a.tokens));

    const topModel = Array.from(modelMap.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    const start = slice[0]?.day ?? '';
    const end = slice[slice.length - 1]?.day ?? '';

    return { usd, tokens, activeDays, sources, topModel, cumulative, start, end };
  }, [state.cost.daily, range, metric]);

  const value = metric === 'apiValue' ? summary.usd : summary.tokens;
  const tier: ShareTier =
    (metric === 'apiValue' && value >= 10_000) || (metric === 'tokens' && value >= 1_000_000_000)
      ? 'blue'
      : (metric === 'apiValue' && value >= 1_000) || (metric === 'tokens' && value >= 100_000_000)
        ? 'black'
        : 'white';

  const palette = TIER_STYLE[tier];
  const dims = FORMAT_SIZE[format];
  const scale = format === 'story' ? 0.52 : 0.72;

  const rangeLabel = (r: ShareRange) => {
    if (r === 'week') return t(isZh, 'Last 7 days', '最近 7 天');
    if (r === 'month') return t(isZh, 'Last 30 days', '最近 30 天');
    if (r === 'quarter') return t(isZh, 'Last 3 months', '最近 3 个月');
    if (r === 'year') return t(isZh, 'This year', '今年');
    return t(isZh, 'All time', '全部时间');
  };

  const heroText = metric === 'apiValue' ? `$${summary.usd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : formatCompactTokens(summary.tokens);

  const renderPNGDataURL = (): string => {
    const scale2x = 2; // 1080px wide export!
    const canvas = document.createElement('canvas');
    canvas.width = dims.w * scale2x;
    canvas.height = dims.h * scale2x;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale2x, scale2x);

    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, dims.w, dims.h);
    ctx.fillStyle = palette.fg;

    // Header
    ctx.font = '700 20px "Instrument Sans", "Segoe UI", sans-serif';
    ctx.fillText('QuotaBar', 34, 54);
    ctx.font = '700 11px Consolas, monospace';
    const badge = tier.toUpperCase();
    const bw = ctx.measureText(badge).width + 18;
    ctx.strokeStyle = palette.fg;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.roundRect(dims.w - 34 - bw, 36, bw, 22, 11);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillText(badge, dims.w - 34 - bw + 9, 51);

    ctx.globalAlpha = 0.65;
    ctx.font = '500 13px "Segoe UI", sans-serif';
    ctx.fillText(`${rangeLabel(range)} · ${summary.start} – ${summary.end}`, 34, 78);

    // Hero
    const heroY = format === 'story' ? 230 : 165;
    ctx.globalAlpha = 0.7;
    ctx.font = '500 14px "Segoe UI", sans-serif';
    ctx.fillText(
      metric === 'apiValue'
        ? t(isZh, 'AI coding, at API prices', '按 API 价格折算的 AI 编码用量')
        : t(isZh, 'Tokens through AI coding tools', 'AI 编码工具处理的 token'),
      34,
      heroY
    );
    ctx.globalAlpha = 1;
    ctx.font = `600 ${format === 'square' ? 54 : 62}px Consolas, monospace`;
    ctx.fillText(heroText, 34, heroY + 62);

    // Cumulative curve
    const cTop = heroY + 88;
    const cH = format === 'story' ? 200 : format === 'square' ? 92 : 145;
    const cW = dims.w - 68;
    const pts = summary.cumulative;
    const maxV = Math.max(0.001, pts[pts.length - 1] ?? 1);
    if (pts.length > 1) {
      ctx.beginPath();
      pts.forEach((v, i) => {
        const px = 34 + (i / (pts.length - 1)) * cW;
        const py = cTop + cH * (1 - v / maxV);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = palette.fg;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.lineTo(34 + cW, cTop + cH);
      ctx.lineTo(34, cTop + cH);
      ctx.closePath();
      ctx.globalAlpha = 0.08;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Sources
    let sy = cTop + cH + 34;
    for (const s of summary.sources) {
      ctx.fillStyle = palette.srcColors[s.source];
      ctx.beginPath();
      ctx.arc(39, sy - 4, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.fg;
      ctx.font = '500 15px "Segoe UI", sans-serif';
      ctx.fillText(COST_SOURCE_META[s.source].displayName, 54, sy);
      ctx.font = '600 15px Consolas, monospace';
      const valStr = metric === 'apiValue' ? `$${s.usd.toFixed(2)}` : formatCompactTokens(s.tokens);
      const vw = ctx.measureText(valStr).width;
      ctx.fillText(valStr, dims.w - 34 - vw, sy);
      sy += 28;
    }

    // Footer
    const fy = dims.h - 40;
    ctx.globalAlpha = 0.18;
    ctx.fillRect(34, fy - 24, dims.w - 68, 1);
    ctx.globalAlpha = 0.7;
    ctx.font = '500 12px "Segoe UI", sans-serif';
    const leftFact = `${t(isZh, `${summary.activeDays} active days`, `活跃 ${summary.activeDays} 天`)}${summary.topModel ? ` · ${summary.topModel}` : ''}`;
    ctx.fillText(leftFact, 34, fy);
    const sigClean = showSig ? signature.trim().replace(/^[@/]+/, '') : '';
    const rightTxt = `${sigClean ? `${sigClean} · ` : ''}quota.bar`;
    ctx.font = '600 12px Consolas, monospace';
    ctx.fillText(rightTxt, dims.w - 34 - ctx.measureText(rightTxt).width, fy);

    return canvas.toDataURL('image/png');
  };

  const handleCopy = async () => {
    const url = renderPNGDataURL();
    const ok = await window.quotabar?.copyImageDataURL(url, `QuotaBar · ${heroText}`);
    setNotice(ok !== false ? t(isZh, 'Copied 1080px PNG to clipboard', '已复制 1080px 高清图片') : t(isZh, 'Copy failed', '复制失败'));
    setTimeout(() => setNotice(null), 2000);
  };

  const handleSave = async () => {
    const url = renderPNGDataURL();
    const ok = await window.quotabar?.saveImageDataURL(url, `quotabar-${range}-${format}.png`);
    if (ok) {
      setNotice(t(isZh, 'Saved PNG', '已保存 PNG 图片'));
      setTimeout(() => setNotice(null), 2000);
    }
  };

  const maxCum = Math.max(0.001, summary.cumulative[summary.cumulative.length - 1] ?? 1);
  const curveH = format === 'story' ? 190 : format === 'square' ? 92 : 140;
  const curveW = 472;
  const polyPts = summary.cumulative
    .map((v, i) => `${((i / Math.max(1, summary.cumulative.length - 1)) * curveW).toFixed(1)},${(curveH * (1 - v / maxCum)).toFixed(1)}`)
    .join(' ');

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', background: '#1c1c1e', color: '#fff' }}>
      {/* Preview Canvas */}
      <div
        className="scroll-hidden"
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: '#161618',
        }}
      >
        <div
          style={{
            width: dims.w * scale,
            height: dims.h * scale,
            borderRadius: 14,
            overflow: 'hidden',
            boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: dims.w,
              height: dims.h,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              background: palette.bg,
              color: palette.fg,
              padding: 34,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="wordmark" style={{ fontSize: 20, fontWeight: 700 }}>
                QuotaBar
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '1.6px',
                  padding: '4px 9px',
                  borderRadius: 999,
                  border: `1px solid ${palette.fg}55`,
                }}
              >
                {tier.toUpperCase()}
              </span>
            </div>
            <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.65, marginTop: 6 }}>
              {rangeLabel(range)} · {summary.start} – {summary.end}
            </div>

            <div style={{ flex: 1 }} />

            <div style={{ fontSize: 14, fontWeight: 500, opacity: 0.7 }}>
              {metric === 'apiValue'
                ? t(isZh, 'AI coding, at API prices', '按 API 价格折算的 AI 编码用量')
                : t(isZh, 'Tokens through AI coding tools', 'AI 编码工具处理的 token')}
            </div>
            <div className="mono" style={{ fontSize: format === 'square' ? 54 : 62, fontWeight: 600, lineHeight: 1.05, marginTop: 4 }}>
              {heroText}
            </div>

            <svg width={curveW} height={curveH} style={{ marginTop: 18, overflow: 'visible' }}>
              <polygon points={`0,${curveH} ${polyPts} ${curveW},${curveH}`} fill={palette.fg} fillOpacity="0.08" />
              <polyline points={polyPts} fill="none" stroke={palette.fg} strokeOpacity="0.9" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 18 }}>
              {summary.sources.map((s) => (
                <div key={s.source} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: palette.srcColors[s.source] }} />
                  <span style={{ fontSize: 15, fontWeight: 500 }}>{COST_SOURCE_META[s.source].displayName}</span>
                  <div style={{ flex: 1 }} />
                  <span className="mono" style={{ fontSize: 15, fontWeight: 600 }}>
                    {metric === 'apiValue'
                      ? formatMoney(s.usd, 'USD')
                      : formatCompactTokens(s.tokens)}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ flex: 1 }} />
            <div style={{ height: 1, background: palette.fg, opacity: 0.18, marginBottom: 12 }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span style={{ opacity: 0.7 }}>
                {t(isZh, `${summary.activeDays} active days`, `活跃 ${summary.activeDays} 天`)}
                {summary.topModel ? ` · ${summary.topModel}` : ''}
              </span>
              <span className="mono" style={{ fontWeight: 600 }}>
                {showSig && signature.trim() ? `${signature.trim()} · ` : ''}quota.bar
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Control Sidebar */}
      <div
        style={{
          width: 276,
          background: '#242426',
          borderLeft: '1px solid rgba(255,255,255,0.08)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div className="app-drag" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>{t(isZh, 'Share Studio', '分享用量卡片')}</span>
          <button
            className="qb-icon-btn app-no-drag"
            onClick={() => void window.quotabar?.windowControl('close')}
          >
            <X size={14} />
          </button>
        </div>

        <ControlGroup label={t(isZh, 'Metric', '展示指标')}>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['apiValue', 'tokens'] as ShareMetric[]).map((m) => (
              <PillBtn key={m} active={metric === m} onClick={() => setMetric(m)}>
                {m === 'apiValue' ? t(isZh, 'API value', 'API 价值') : t(isZh, 'Tokens', 'Token 数')}
              </PillBtn>
            ))}
          </div>
        </ControlGroup>

        <ControlGroup label={t(isZh, 'Time range', '时间范围')}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {(['week', 'month', 'quarter', 'year', 'all'] as ShareRange[]).map((r) => (
              <PillBtn key={r} active={range === r} onClick={() => setRange(r)}>
                {rangeLabel(r)}
              </PillBtn>
            ))}
          </div>
        </ControlGroup>

        <ControlGroup label={t(isZh, 'Aspect ratio (1080px)', '比例（1080px 导出）')}>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['feed', 'square', 'story'] as ShareFormat[]).map((f) => (
              <PillBtn key={f} active={format === f} onClick={() => setFormat(f)}>
                {f === 'feed' ? '4:5' : f === 'square' ? '1:1' : '9:16'}
              </PillBtn>
            ))}
          </div>
        </ControlGroup>

        <ControlGroup label={t(isZh, 'Signature', '署名')}>
          <input
            className="qb-input"
            style={{ background: 'rgba(255,255,255,0.06)', color: '#fff', borderColor: 'rgba(255,255,255,0.14)' }}
            placeholder="@yourname"
            value={signature}
            onChange={(e) => {
              setSignature(e.target.value);
              void updateConfig({ shareSignature: e.target.value });
            }}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'rgba(255,255,255,0.7)', marginTop: 4 }}>
            <input
              type="checkbox"
              checked={showSig}
              onChange={(e) => {
                setShowSig(e.target.checked);
                void updateConfig({ shareShowsSignature: e.target.checked });
              }}
            />
            {t(isZh, 'Show signature on card', '在卡片底部显示署名')}
          </label>
        </ControlGroup>

        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', lineHeight: 1.45 }}>
          {t(
            isZh,
            'White card under $1K · Black card $1K+ · Blue card $10K+.',
            '1000 美元以下白卡 · 满 1000 美元变黑卡 · 满 1 万美元变蓝卡。'
          )}
        </div>

        <div style={{ flex: 1 }} />

        {notice && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#3dd68c' }}>
            <Check size={13} />
            <span>{notice}</span>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            onClick={() => void handleCopy()}
            style={{
              height: 34,
              borderRadius: 8,
              border: 'none',
              background: '#fff',
              color: '#000',
              fontSize: 12.5,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <Copy size={13} />
            <span>{t(isZh, 'Copy Image', '复制图片')}</span>
          </button>
          <button
            onClick={() => void handleSave()}
            style={{
              height: 34,
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.16)',
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: 12.5,
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <Download size={13} />
            <span>{t(isZh, 'Save 1080px PNG', '保存 1080px PNG')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function ControlGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.55)' }}>{label}</span>
      {children}
    </div>
  );
}

function PillBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        flex: 1,
        border: 'none',
        borderRadius: 7,
        padding: '6px 8px',
        background: active ? '#e4e4e7' : 'rgba(255,255,255,0.08)',
        color: active ? '#18181b' : '#fff',
        fontSize: 11.5,
        fontWeight: active ? 600 : 400,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  );
}
