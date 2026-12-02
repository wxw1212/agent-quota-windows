import React, { useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, Eye, EyeOff, KeyRound, Plus, Search, Trash2 } from 'lucide-react';
import { ALL_PROVIDERS } from '../../shared/providers';
import { t } from '../../shared/format';
import { PALETTE } from '../../shared/usageRamp';
import type { AppStateSnapshot, ProviderID, QuotaConfig } from '../../shared/types';
import { ProviderGlyph } from '../components/Primitives';
import { GlassSegmented, SettingsCard, StatusPill } from './SettingsPrimitives';

type FilterKind = 'all' | 'enabled' | 'needsSetup';

export function ProvidersPane({
  state,
  isZh,
  isDark,
  initialExpanded,
  updateConfig,
}: {
  state: AppStateSnapshot;
  isZh: boolean;
  isDark: boolean;
  initialExpanded?: ProviderID;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<unknown>;
}) {
  const cfg = state.config;
  const [filter, setFilter] = useState<FilterKind>('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<ProviderID | null>(initialExpanded ?? null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string; testing?: boolean }>>({});
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeySecret, setNewKeySecret] = useState('');

  const filtered = ALL_PROVIDERS.filter((meta) => {
    const enabled = cfg.enabled.includes(meta.id);
    const info = state.configuredMap[meta.id];
    if (filter === 'enabled' && !enabled) return false;
    if (filter === 'needsSetup' && info?.configured) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      if (!meta.nameEn.toLowerCase().includes(q) && !meta.nameZh.toLowerCase().includes(q) && !meta.id.includes(q)) {
        return false;
      }
    }
    return true;
  });

  const toggleProvider = (id: ProviderID) => {
    const on = cfg.enabled.includes(id);
    const next = on ? cfg.enabled.filter((x) => x !== id) : [...cfg.enabled, id];
    void updateConfig({ enabled: next });
  };

  const handleSaveCred = async (id: ProviderID) => {
    const secret = drafts[id] ?? '';
    await window.quotabar?.setCredential(id, secret);
    setDrafts((d) => ({ ...d, [id]: '' }));
    void window.quotabar?.refreshProvider(id);
  };

  const handleTest = async (id: ProviderID) => {
    setTestResults((r) => ({ ...r, [id]: { ok: true, message: t(isZh, 'Testing…', '正在测试…'), testing: true } }));
    if (drafts[id]?.trim()) {
      await window.quotabar?.setCredential(id, drafts[id].trim());
    }
    const res = (await window.quotabar?.testProvider(id)) ?? {
      ok: true,
      message: t(isZh, 'Preview mode active', '演示模式已启用'),
    };
    setTestResults((r) => ({ ...r, [id]: res }));
  };

  return (
    <>
      {/* Filter & Search bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <GlassSegmented
          maxWidth={300}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t(isZh, `All (${ALL_PROVIDERS.length})`, `全部 (${ALL_PROVIDERS.length})`) },
            { value: 'enabled', label: t(isZh, `Enabled (${cfg.enabled.length})`, `已启用 (${cfg.enabled.length})`) },
            { value: 'needsSetup', label: t(isZh, 'Needs setup', '待配置') },
          ]}
        />
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={13}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--settings-text-tertiary)',
            }}
          />
          <input
            className="qb-input"
            placeholder={t(isZh, 'Filter providers…', '搜索服务商…')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ paddingLeft: 30 }}
          />
        </div>
      </div>

      {/* Provider rows */}
      <SettingsCard>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {filtered.map((meta, idx) => {
            const on = cfg.enabled.includes(meta.id);
            const isOpen = expanded === meta.id;
            const info = state.configuredMap[meta.id];
            const keys = cfg.keyAccounts[meta.id] ?? [];
            const activeKeyId = cfg.activeKeyAccounts[meta.id] ?? null;
            const name = isZh ? meta.nameZh : meta.nameEn;

            const pill: { text: string; tone: 'ready' | 'attention' | 'idle' } = !on
              ? { text: t(isZh, 'Off', '未开启'), tone: 'idle' }
              : cfg.demoMode || info?.configured
                ? {
                    text: info?.sourceSummary || (cfg.demoMode ? t(isZh, 'Preview', '演示数据') : t(isZh, 'Ready', '已就绪')),
                    tone: 'ready',
                  }
                : { text: t(isZh, 'Needs setup', '待配置'), tone: 'attention' };

            return (
              <div
                key={meta.id}
                style={{
                  borderTop: idx > 0 ? '1px solid var(--settings-surface-strong)' : undefined,
                  paddingTop: idx > 0 ? 8 : 0,
                  paddingBottom: 6,
                }}
              >
                {/* Collapsed header row */}
                <div
                  onClick={() => setExpanded(isOpen ? null : meta.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 34,
                    cursor: 'pointer',
                  }}
                >
                  <ProviderGlyph id={meta.id} size={18} onDark={isDark} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--settings-text)' }}>{name}</span>
                  {meta.isExperimental && (
                    <span
                      className="mono"
                      style={{
                        fontSize: 9,
                        fontWeight: 600,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: 'var(--settings-surface-strong)',
                        color: 'var(--settings-text-secondary)',
                      }}
                    >
                      {t(isZh, 'EXPERIMENTAL', '实验性')}
                    </span>
                  )}
                  <div style={{ flex: 1 }} />
                  <StatusPill text={pill.text} tone={pill.tone} />
                  <ChevronDown
                    size={13}
                    style={{
                      color: 'var(--settings-text-tertiary)',
                      transform: isOpen ? 'rotate(180deg)' : undefined,
                      transition: 'transform 0.18s ease',
                    }}
                  />
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    data-checked={on ? 'true' : 'false'}
                    className="qb-switch"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleProvider(meta.id);
                    }}
                  />
                </div>

                {/* Expanded configuration area */}
                {isOpen && (
                  <div
                    className="qb-detail-reveal"
                    style={{
                      marginTop: 10,
                      marginLeft: 28,
                      paddingBottom: 6,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 11.5, color: 'var(--settings-text-secondary)', lineHeight: 1.5 }}>
                      {isZh ? meta.credentialHintZh || meta.setupHintZh : meta.credentialHintEn || meta.setupHintEn}
                    </div>

                    {/* Credential input (for manual / optional providers) */}
                    {meta.credentialMode !== 'auto' && (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <div style={{ position: 'relative', flex: 1 }}>
                          <input
                            className="qb-input mono"
                            type={revealed[meta.id] ? 'text' : 'password'}
                            placeholder={
                              info?.hasStoredCredential
                                ? t(isZh, 'Saved in Windows DPAPI Keychain (paste to replace)', '已加密保存在 Windows DPAPI（粘贴以替换）')
                                : t(isZh, 'Paste API key, token, or Cookie header…', '粘贴 API Key、Token 或 Cookie 头…')
                            }
                            value={drafts[meta.id] ?? ''}
                            onChange={(e) => setDrafts((d) => ({ ...d, [meta.id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && drafts[meta.id]?.trim()) void handleSaveCred(meta.id);
                            }}
                            style={{ paddingRight: 30 }}
                          />
                          <button
                            type="button"
                            onClick={() => setRevealed((r) => ({ ...r, [meta.id]: !r[meta.id] }))}
                            style={{
                              position: 'absolute',
                              right: 6,
                              top: '50%',
                              transform: 'translateY(-50%)',
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--settings-text-secondary)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                            }}
                          >
                            {revealed[meta.id] ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        </div>

                        <button
                          className="qb-glass-btn prominent"
                          disabled={!drafts[meta.id]?.trim()}
                          onClick={() => void handleSaveCred(meta.id)}
                        >
                          {t(isZh, 'Save', '保存')}
                        </button>

                        {info?.hasStoredCredential && (
                          <button
                            className="qb-glass-btn destructive"
                            onClick={() => void window.quotabar?.clearCredential(meta.id)}
                          >
                            {t(isZh, 'Clear', '清除')}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Actions row: Test Connection + Open Console */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        className="qb-glass-btn"
                        disabled={testResults[meta.id]?.testing}
                        onClick={() => void handleTest(meta.id)}
                      >
                        {t(isZh, 'Test connection', '测试连接')}
                      </button>

                      <button
                        className="qb-glass-btn"
                        onClick={() => void window.quotabar?.openExternal(meta.dashboardURL)}
                      >
                        <span>{t(isZh, 'Open console', '打开控制台')}</span>
                        <ArrowUpRight size={12} />
                      </button>

                      {testResults[meta.id] && (
                        <span
                          style={{
                            fontSize: 11.5,
                            color: testResults[meta.id].ok ? PALETTE.live : PALETTE.amber,
                          }}
                        >
                          {testResults[meta.id].message}
                        </span>
                      )}
                    </div>

                    {/* Multi-key accounts (v0.6.8 feature) */}
                    {meta.credentialMode !== 'auto' && (
                      <div
                        style={{
                          marginTop: 4,
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--settings-surface)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: 'var(--settings-text-secondary)' }}>
                          <KeyRound size={12} />
                          <span>{t(isZh, 'More Keys (e.g. Work / Personal)', '更多 Key（如公司 / 个人账号）')}</span>
                        </div>
                        {keys.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {keys.map((k) => {
                              const isActive = activeKeyId === k.id;
                              return (
                                <div key={k.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                                  <span style={{ fontWeight: 600 }}>{k.name}</span>
                                  <span className="mono" style={{ fontSize: 11, color: 'var(--settings-text-tertiary)' }}>
                                    {k.masked}
                                  </span>
                                  <div style={{ flex: 1 }} />
                                  <button
                                    className={`qb-glass-btn ${isActive ? 'prominent' : ''}`}
                                    style={{ height: 24, minWidth: 52, fontSize: 11 }}
                                    onClick={() =>
                                      void window.quotabar?.setActiveKeyAccount(meta.id, isActive ? null : k.id)
                                    }
                                  >
                                    {isActive ? <Check size={11} /> : null}
                                    {isActive ? t(isZh, 'Active', '使用中') : t(isZh, 'Use', '使用')}
                                  </button>
                                  <button
                                    className="qb-glass-btn destructive"
                                    style={{ height: 24, minWidth: 28, padding: '0 6px' }}
                                    onClick={() => void window.quotabar?.removeKeyAccount(meta.id, k.id)}
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            className="qb-input"
                            style={{ width: 120 }}
                            placeholder={t(isZh, 'Label', '名称')}
                            value={newKeyName}
                            onChange={(e) => setNewKeyName(e.target.value)}
                          />
                          <input
                            className="qb-input mono"
                            type="password"
                            placeholder={t(isZh, 'Key or Cookie…', 'Key 或 Cookie…')}
                            value={newKeySecret}
                            onChange={(e) => setNewKeySecret(e.target.value)}
                          />
                          <button
                            className="qb-glass-btn"
                            disabled={!newKeySecret.trim()}
                            onClick={async () => {
                              await window.quotabar?.addKeyAccount(meta.id, newKeyName || 'Key', newKeySecret.trim());
                              setNewKeyName('');
                              setNewKeySecret('');
                            }}
                          >
                            <Plus size={12} />
                            {t(isZh, 'Add', '添加')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SettingsCard>
    </>
  );
}
