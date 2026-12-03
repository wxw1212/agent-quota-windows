import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';

export function HelpMark({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <HelpCircle
        size={12}
        style={{
          color: open ? 'var(--settings-text)' : 'var(--settings-text-tertiary)',
          cursor: 'pointer',
          transition: 'color 0.12s ease',
        }}
        onClick={() => setOpen((o) => !o)}
      />
      {open && (
        <span
          style={{
            position: 'absolute',
            top: 20,
            left: -8,
            width: 250,
            padding: '8px 10px',
            borderRadius: 8,
            background: '#18181b',
            color: '#f4f4f5',
            border: '1px solid rgba(255,255,255,0.12)',
            fontSize: 11.5,
            lineHeight: 1.45,
            zIndex: 50,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            pointerEvents: 'none',
          }}
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function SettingsCard({
  title,
  help,
  children,
}: {
  title?: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        background: 'var(--settings-card)',
        border: '1px solid var(--settings-card-border)',
        borderRadius: 14,
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {title && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--settings-text-secondary)' }}>{title}</span>
          {help && <HelpMark text={help} />}
        </div>
      )}
      {children}
    </div>
  );
}

export function SettingRow({
  title,
  caption,
  children,
}: {
  title: string;
  caption?: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
      <div
        style={{
          width: 132,
          flexShrink: 0,
          paddingTop: 6,
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          fontSize: 13,
          color: 'var(--settings-text)',
        }}
      >
        <span>{title}</span>
        {caption && <HelpMark text={caption} />}
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>{children}</div>
    </div>
  );
}

export function SettingToggle({
  title,
  caption,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  caption?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 30,
        gap: 12,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, color: 'var(--settings-text)' }}>
        <span>{title}</span>
        {caption && <HelpMark text={caption} />}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        data-checked={checked ? 'true' : 'false'}
        className="qb-switch"
        onClick={() => !disabled && onChange(!checked)}
      />
    </div>
  );
}

export function GlassSegmented<T extends string | number>({
  options,
  value,
  onChange,
  maxWidth = 440,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  maxWidth?: number;
}) {
  return (
    <div
      style={{
        display: 'inline-flex',
        gap: 2,
        padding: 3,
        borderRadius: 7,
        background: 'var(--settings-field)',
        border: '1px solid var(--settings-edge)',
        width: '100%',
        maxWidth,
      }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            className="qb-seg"
            data-active={active ? 'true' : 'false'}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            style={{
              flex: 1,
              minWidth: 0,
              height: 24,
              border: 'none',
              outline: 'none',
              appearance: 'none',
              WebkitAppRegion: 'no-drag',
              borderRadius: 4,
              color: active ? 'var(--settings-ink)' : 'var(--settings-text)',
              fontSize: 12,
              fontWeight: active ? 600 : 400,
              cursor: 'pointer',
              padding: '0 8px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              transition: 'background 0.18s var(--ease-strong), color 0.14s ease',
            } as React.CSSProperties}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function StatusPill({ text, tone }: { text: string; tone: 'ready' | 'attention' | 'idle' }) {
  const color = tone === 'ready' ? '#34C759' : tone === 'attention' ? '#F5A524' : 'var(--settings-text-tertiary)';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 11,
        color: 'var(--settings-text-secondary)',
        padding: '2px 8px',
        borderRadius: 999,
        background: 'var(--settings-surface)',
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: color }} />
      <span>{text}</span>
    </span>
  );
}
