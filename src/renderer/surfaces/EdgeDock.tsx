import React, { useEffect, useRef, useState } from 'react';
import { selectHeadlineWindow } from '../../shared/defaults';
import { t } from '../../shared/format';
import { PALETTE, shownPercent, usageRampHex } from '../../shared/usageRamp';
import type { AppStateSnapshot, ProviderID, QuotaConfig } from '../../shared/types';
import { ArcRing, ProviderGlyph } from '../components/Primitives';

export function EdgeDock({
  state,
  isZh,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const cfg = state.config;
  const [expanded, setExpanded] = useState(cfg.dockAlwaysVisible);
  const [hoveredId, setHoveredId] = useState<ProviderID | null>(null);
  const hideTimer = useRef<number | null>(null);

  const hidden = new Set(cfg.hiddenProviders.dock ?? []);
  const providers =
    cfg.dockPin && cfg.enabled.includes(cfg.dockPin)
      ? [cfg.dockPin]
      : cfg.enabled.filter((id) => !hidden.has(id));

  const isLeft = cfg.dockEdge === 'left';
  const open = expanded || cfg.dockAlwaysVisible;

  const headlineUsed = (() => {
    const sel = cfg.selected && providers.includes(cfg.selected) ? cfg.selected : providers[0];
    if (!sel) return undefined;
    const ph = state.phases[sel];
    const snap = ph && (ph.kind === 'loaded' || ph.kind === 'stale') ? ph.snapshot : undefined;
    return selectHeadlineWindow(snap, cfg.headlineWindows[sel])?.usedPercent;
  })();

  const openDock = () => {
    if (hideTimer.current) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    if (!expanded) {
      setExpanded(true);
      void window.quotabar?.setDockExpanded(true);
    }
  };

  const scheduleClose = () => {
    // The main process watches the pointer and folds the strip (and its callout) once
    // it is off both; here we only drop the hover highlight.
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      setHoveredId(null);
    }, 320);
  };

  useEffect(() => {
    if (!window.quotabar?.onOverlayCollapse) return;
    return window.quotabar.onOverlayCollapse(() => {
      if (hideTimer.current) {
        window.clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      setHoveredId(null);
      setExpanded(false);
    });
  }, []);

  if (!open) {
    const fillPct = headlineUsed !== undefined ? shownPercent(headlineUsed, cfg.meterMode) : 0;
    const barColor = headlineUsed !== undefined ? `#${usageRampHex(headlineUsed)}` : 'rgba(255,255,255,0.28)';
    return (
      <div data-passthrough
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: isLeft ? 'flex-start' : 'flex-end',
        }}
      >
        <div
          onMouseEnter={openDock}
          onClick={openDock}
          title={t(isZh, 'QuotaBar Edge Dock', 'QuotaBar 边缘停靠条')}
          style={{
            width: 18,
            height: 92,
            background: '#000000',
            borderRadius: isLeft ? '0 14px 14px 0' : '14px 0 0 14px',
            border: '1px solid rgba(255,255,255,0.14)',
            borderLeft: isLeft ? 'none' : undefined,
            borderRight: isLeft ? undefined : 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <div
            style={{
              width: 4,
              height: 54,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.14)',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'flex-end',
            }}
          >
            <div
              style={{
                width: '100%',
                height: `${Math.max(8, fillPct)}%`,
                background: barColor,
                borderRadius: 999,
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-passthrough
      onMouseEnter={openDock}
      onMouseLeave={scheduleClose}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: isLeft ? 'flex-start' : 'flex-end',
      }}
    >
      <div
        className="scroll-hidden"
        style={{
          width: 74,
          height: '100%',
          maxHeight: '100%',
          background: '#000000',
          borderRadius: isLeft ? '0 18px 18px 0' : '18px 0 0 18px',
          border: '1px solid rgba(255,255,255,0.14)',
          borderLeft: isLeft ? 'none' : undefined,
          borderRight: isLeft ? undefined : 'none',
          padding: '14px 0 10px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 12,
        }}
      >
        {providers.map((id, idx) => {
          const ph = state.phases[id];
          const snap = ph && (ph.kind === 'loaded' || ph.kind === 'stale') ? ph.snapshot : undefined;
          const h = selectHeadlineWindow(snap, cfg.headlineWindows[id]);
          const used = h?.usedPercent;
          const shown = used !== undefined ? shownPercent(used, cfg.meterMode) : undefined;
          const selected = cfg.selected === id;
          const hovered = hoveredId === id;
          const tint = used !== undefined ? `#${usageRampHex(used)}` : 'rgba(255,255,255,0.22)';

          return (
            <div
              key={id}
              onMouseEnter={() => {
                setHoveredId(id);
                void window.quotabar?.showDockCallout(id, 14 + idx * 68, false);
              }}
              onClick={() => void updateConfig({ selected: id })}
              onDoubleClick={() => void window.quotabar?.openMenuPanel()}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: 46,
                  height: 46,
                  borderRadius: '50%',
                  background: selected ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: hovered ? 'scale(1.12)' : 'scale(1)',
                  transition: 'transform 0.22s var(--ease-spring), background 0.16s ease',
                }}
              >
                <ArcRing size={46} lineWidth={3} fraction={(shown ?? 0) / 100} color={tint} />
                <div style={{ position: 'absolute', display: 'flex' }}>
                  <ProviderGlyph id={id} size={24} onDark />
                </div>
              </div>
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: selected ? PALETTE.live : 'transparent',
                  transition: 'background 0.18s ease',
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
