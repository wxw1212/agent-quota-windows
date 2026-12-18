import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { QuotaBarAPI, SettingsSection } from '../../shared/ipc';
import type { AppStateSnapshot, DeskCard, ProviderID, QuotaConfig } from '../../shared/types';

function subscribe<T>(event: string, cb: (payload: T) => void): () => void {
  let active = true;
  let unlisten: (() => void) | null = null;
  listen<T>(event, (ev) => {
    if (active) cb(ev.payload);
  }).then((fn) => {
    if (active) {
      unlisten = fn;
    } else {
      fn();
    }
  });
  return () => {
    active = false;
    unlisten?.();
  };
}

export const tauriQuotaBarAPI: QuotaBarAPI = {
  getState: () => invoke<AppStateSnapshot>('qb_get_state'),
  onStateChange: (cb) => subscribe<AppStateSnapshot>('qb:state', cb),
  updateConfig: (patch: Partial<QuotaConfig>) => invoke<AppStateSnapshot>('qb_update_config', { patch }),
  refreshAll: () => invoke<void>('qb_refresh_all'),
  refreshProvider: (id: ProviderID) => invoke<void>('qb_refresh_provider', { id }),
  testProvider: (id: ProviderID) => invoke<{ ok: boolean; message: string }>('qb_test_provider', { id }),
  setCredential: (id: ProviderID, secret: string, keyAccountId?: string) =>
    invoke<void>('qb_set_credential', { id, secret, keyAccountId }),
  clearCredential: (id: ProviderID, keyAccountId?: string) =>
    invoke<void>('qb_clear_credential', { id, keyAccountId }),
  addKeyAccount: (id: ProviderID, name: string, secret: string) =>
    invoke<void>('qb_add_key_account', { id, name, secret }),
  removeKeyAccount: (id: ProviderID, accountId: string) =>
    invoke<void>('qb_remove_key_account', { id, accountId }),
  setActiveKeyAccount: (id: ProviderID, accountId: string | null) =>
    invoke<void>('qb_set_active_key_account', { id, accountId }),
  openSettings: (section?: SettingsSection, provider?: ProviderID) =>
    invoke<void>('qb_open_settings', { section, provider }),
  openShareStudio: () => invoke<void>('qb_open_share_studio'),
  closeMenuPanel: () => invoke<void>('qb_close_menu_panel'),
  openMenuPanel: () => invoke<void>('qb_open_menu_panel'),
  resizeMenuPanel: (height: number) => invoke<void>('qb_resize_menu_panel', { height }),
  setIslandExpanded: (expanded: boolean, height?: number, width?: number) =>
    invoke<void>('qb_set_island_expanded', { expanded, height, width }),
  setDockExpanded: (expanded: boolean) => invoke<void>('qb_set_dock_expanded', { expanded }),
  showDockCallout: (provider: ProviderID | null, yOffset?: number, detail?: boolean) =>
    invoke<void>('qb_show_dock_callout', { provider, yOffset, detail }),
  resizeDockCallout: (height: number) => invoke<void>('qb_resize_dock_callout', { height }),
  setDockCalloutHovered: (hovered: boolean) => invoke<void>('qb_set_dock_callout_hovered', { hovered }),
  setIgnoreMouse: (ignore: boolean) => invoke<void>('qb_set_ignore_mouse', { ignore }),
  updateDeskCard: (cardId: string, patch: Partial<DeskCard>) =>
    invoke<void>('qb_update_desk_card', { cardId, patch }),
  addDeskCard: (nearId?: string) => invoke<void>('qb_add_desk_card', { nearId }),
  removeDeskCard: (cardId: string) => invoke<void>('qb_remove_desk_card', { cardId }),
  moveDeskCard: (cardId: string, dx: number, dy: number) => invoke<void>('qb_move_desk_card', { cardId, dx, dy }),
  openExternal: (url: string) => invoke<void>('qb_open_external', { url }),
  copyImageDataURL: (dataURL: string, text?: string) =>
    invoke<boolean>('qb_copy_image_data_url', { dataUrl: dataURL, text }),
  saveImageDataURL: (dataURL: string, defaultFilename: string) =>
    invoke<boolean>('qb_save_image_data_url', { dataUrl: dataURL, defaultFilename }),
  windowControl: (action) => invoke<void>('qb_window_control', { action }),
  quitApp: () => invoke<void>('qb_quit_app'),
  onSettingsNavigate: (cb) =>
    subscribe<{ section?: SettingsSection; provider?: ProviderID }>('qb:settingsNavigate', cb),
  onDockCalloutUpdate: (cb) => subscribe<{ provider: ProviderID | null; detail: boolean }>('qb:dockCallout', cb),
  onOverlayCollapse: (cb) => subscribe<void>('qb:overlayCollapse', () => cb()),
};

export function installTauriBridge(): void {
  if (typeof window !== 'undefined' && !window.quotabar && '__TAURI_INTERNALS__' in window) {
    window.quotabar = tauriQuotaBarAPI;
  }
}
