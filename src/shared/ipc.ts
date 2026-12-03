import type { AppStateSnapshot, DeskCard, ProviderID, QuotaConfig } from './types';

export type SettingsSection =
  | 'providers'
  | 'usage'
  | 'status'
  | 'appearance'
  | 'presentation'
  | 'alerts'
  | 'general'
  | 'about';

export interface QuotaBarAPI {
  getState: () => Promise<AppStateSnapshot>;
  onStateChange: (cb: (state: AppStateSnapshot) => void) => () => void;
  updateConfig: (patch: Partial<QuotaConfig>) => Promise<AppStateSnapshot>;
  refreshAll: () => Promise<void>;
  refreshProvider: (id: ProviderID) => Promise<void>;
  testProvider: (id: ProviderID) => Promise<{ ok: boolean; message: string }>;
  setCredential: (id: ProviderID, secret: string, keyAccountId?: string) => Promise<void>;
  clearCredential: (id: ProviderID, keyAccountId?: string) => Promise<void>;
  addKeyAccount: (id: ProviderID, name: string, secret: string) => Promise<void>;
  removeKeyAccount: (id: ProviderID, accountId: string) => Promise<void>;
  setActiveKeyAccount: (id: ProviderID, accountId: string | null) => Promise<void>;
  openSettings: (section?: SettingsSection, provider?: ProviderID) => Promise<void>;
  openShareStudio: () => Promise<void>;
  closeMenuPanel: () => Promise<void>;
  openMenuPanel: () => Promise<void>;
  resizeMenuPanel: (height: number) => Promise<void>;
  setIslandExpanded: (expanded: boolean, height?: number, width?: number) => Promise<void>;
  setDockExpanded: (expanded: boolean) => Promise<void>;
  showDockCallout: (provider: ProviderID | null, yOffset?: number, detail?: boolean) => Promise<void>;
  resizeDockCallout: (height: number) => Promise<void>;
  setDockCalloutHovered: (hovered: boolean) => Promise<void>;
  setIgnoreMouse: (ignore: boolean) => Promise<void>;
  updateDeskCard: (cardId: string, patch: Partial<DeskCard>) => Promise<void>;
  addDeskCard: (nearId?: string) => Promise<void>;
  removeDeskCard: (cardId: string) => Promise<void>;
  moveDeskCard: (cardId: string, dx: number, dy: number) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  copyImageDataURL: (dataURL: string, text?: string) => Promise<boolean>;
  saveImageDataURL: (dataURL: string, defaultFilename: string) => Promise<boolean>;
  windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
  quitApp: () => Promise<void>;
  onSettingsNavigate: (cb: (payload: { section?: SettingsSection; provider?: ProviderID }) => void) => () => void;
  onDockCalloutUpdate: (cb: (payload: { provider: ProviderID | null; detail: boolean }) => void) => () => void;
  onOverlayCollapse: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    quotabar: QuotaBarAPI;
  }
}
