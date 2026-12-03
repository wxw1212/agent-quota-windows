import { contextBridge, ipcRenderer } from 'electron';
import type { QuotaBarAPI, SettingsSection } from '../shared/ipc';
import type { AppStateSnapshot, DeskCard, ProviderID, QuotaConfig } from '../shared/types';

const api: QuotaBarAPI = {
  getState: () => ipcRenderer.invoke('qb:getState'),
  onStateChange: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, state: AppStateSnapshot) => cb(state);
    ipcRenderer.on('qb:state', handler);
    return () => ipcRenderer.removeListener('qb:state', handler);
  },
  updateConfig: (patch: Partial<QuotaConfig>) => ipcRenderer.invoke('qb:updateConfig', patch),
  refreshAll: () => ipcRenderer.invoke('qb:refreshAll'),
  refreshProvider: (id: ProviderID) => ipcRenderer.invoke('qb:refreshProvider', id),
  testProvider: (id: ProviderID) => ipcRenderer.invoke('qb:testProvider', id),
  setCredential: (id: ProviderID, secret: string, keyAccountId?: string) =>
    ipcRenderer.invoke('qb:setCredential', id, secret, keyAccountId),
  clearCredential: (id: ProviderID, keyAccountId?: string) =>
    ipcRenderer.invoke('qb:clearCredential', id, keyAccountId),
  addKeyAccount: (id: ProviderID, name: string, secret: string) =>
    ipcRenderer.invoke('qb:addKeyAccount', id, name, secret),
  removeKeyAccount: (id: ProviderID, accountId: string) =>
    ipcRenderer.invoke('qb:removeKeyAccount', id, accountId),
  setActiveKeyAccount: (id: ProviderID, accountId: string | null) =>
    ipcRenderer.invoke('qb:setActiveKeyAccount', id, accountId),
  openSettings: (section?: SettingsSection, provider?: ProviderID) =>
    ipcRenderer.invoke('qb:openSettings', section, provider),
  openShareStudio: () => ipcRenderer.invoke('qb:openShareStudio'),
  closeMenuPanel: () => ipcRenderer.invoke('qb:closeMenuPanel'),
  openMenuPanel: () => ipcRenderer.invoke('qb:openMenuPanel'),
  resizeMenuPanel: (height: number) => ipcRenderer.invoke('qb:resizeMenuPanel', height),
  setIslandExpanded: (expanded: boolean, height?: number, width?: number) =>
    ipcRenderer.invoke('qb:setIslandExpanded', expanded, height, width),
  setDockExpanded: (expanded: boolean) => ipcRenderer.invoke('qb:setDockExpanded', expanded),
  showDockCallout: (provider: ProviderID | null, yOffset?: number, detail?: boolean) =>
    ipcRenderer.invoke('qb:showDockCallout', provider, yOffset, detail),
  resizeDockCallout: (height: number) => ipcRenderer.invoke('qb:resizeDockCallout', height),
  setDockCalloutHovered: (hovered: boolean) => ipcRenderer.invoke('qb:setDockCalloutHovered', hovered),
  setIgnoreMouse: (ignore: boolean) => ipcRenderer.invoke('qb:setIgnoreMouse', ignore),
  updateDeskCard: (cardId: string, patch: Partial<DeskCard>) =>
    ipcRenderer.invoke('qb:updateDeskCard', cardId, patch),
  addDeskCard: (nearId?: string) => ipcRenderer.invoke('qb:addDeskCard', nearId),
  removeDeskCard: (cardId: string) => ipcRenderer.invoke('qb:removeDeskCard', cardId),
  moveDeskCard: (cardId: string, dx: number, dy: number) => ipcRenderer.invoke('qb:moveDeskCard', cardId, dx, dy),
  openExternal: (url: string) => ipcRenderer.invoke('qb:openExternal', url),
  copyImageDataURL: (dataURL: string, text?: string) => ipcRenderer.invoke('qb:copyImageDataURL', dataURL, text),
  saveImageDataURL: (dataURL: string, defaultFilename: string) =>
    ipcRenderer.invoke('qb:saveImageDataURL', dataURL, defaultFilename),
  windowControl: (action) => ipcRenderer.invoke('qb:windowControl', action),
  quitApp: () => ipcRenderer.invoke('qb:quitApp'),
  onSettingsNavigate: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: { section?: SettingsSection; provider?: ProviderID }) =>
      cb(payload);
    ipcRenderer.on('qb:settingsNavigate', handler);
    return () => ipcRenderer.removeListener('qb:settingsNavigate', handler);
  },
  onDockCalloutUpdate: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: { provider: ProviderID | null; detail: boolean }) =>
      cb(payload);
    ipcRenderer.on('qb:dockCallout', handler);
    return () => ipcRenderer.removeListener('qb:dockCallout', handler);
  },
  onOverlayCollapse: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('qb:overlayCollapse', handler);
    return () => ipcRenderer.removeListener('qb:overlayCollapse', handler);
  },
};

contextBridge.exposeInMainWorld('quotabar', api);
