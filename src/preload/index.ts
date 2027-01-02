import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const api = {
  listAccounts: () => ipcRenderer.invoke('accounts:list'),
  addAccount: (input: unknown) => ipcRenderer.invoke('accounts:add', input),
  removeAccount: (id: number) => ipcRenderer.invoke('accounts:remove', id),
  appInfo: () => ipcRenderer.invoke('app:info'),
  syncAccount: (accountId: number, folderPath?: string) => ipcRenderer.invoke('mail:sync', accountId, folderPath),
  refreshAccount: (accountId: number, folderPath?: string, sinceIso?: string) => ipcRenderer.invoke('mail:refresh', accountId, folderPath, sinceIso ?? ''),
  listMessages: (accountId?: number, folderPath?: string) => ipcRenderer.invoke('messages:list', accountId, folderPath),
  searchMessages: (query: string, accountId?: number) => ipcRenderer.invoke('messages:search', query, accountId),
  listTags: (messageId?: number) => ipcRenderer.invoke('tags:list', messageId),
  addTag: (name: string, color: string, messageId?: number) => ipcRenderer.invoke('tags:add', name, color, messageId),
  removeTag: (messageId: number, name: string) => ipcRenderer.invoke('tags:remove', messageId, name),
  listByTag: (tagname: string, accountId?: number) => ipcRenderer.invoke('messages:listByTag', tagname, accountId),
  getMessage: (id: number) => ipcRenderer.invoke('messages:get', id),
  listAttachments: (messageId: number) => ipcRenderer.invoke('attachments:list', messageId),
  downloadAttachment: (id: number) => ipcRenderer.invoke('attachments:download', id),
  getLayout: () => ipcRenderer.invoke('layout:get'),
  saveLayout: (layout: unknown) => ipcRenderer.invoke('layout:save', layout),
  sendMail: (input: unknown) => ipcRenderer.invoke('mail:send', input),
  saveDraft: (input: unknown) => ipcRenderer.invoke('mail:saveDraft', input),
  setMessageSeen: (id: number, seen: boolean) => ipcRenderer.invoke('messages:setSeen', id, seen),
  archiveMessage: (id: number) => ipcRenderer.invoke('messages:archive', id),
  snoozeMessage: (id: number, until: string) => ipcRenderer.invoke('messages:snooze', id, until),
  deleteMessage: (id: number) => ipcRenderer.invoke('messages:delete', id)
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
