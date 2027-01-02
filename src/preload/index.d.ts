import { ElectronAPI } from '@electron-toolkit/preload'

export type AccountInput = {
  name: string
  email: string
  imapHost: string
  imapPort: number
  smtpHost: string
  smtpPort: number
  username: string
  password: string
}

export type AccountRow = {
  id: number
  name: string
  email: string
  imap_host: string
  imap_port: number
  username: string
}

export type MessageRow = {
  id: number
  subject: string
  from_name: string
  from_address: string
  date: string | null
  to_address?: string | null
  snippet: string
  seen: number
  account_id: number
  body_html?: string | null
  body_text?: string | null
}

export type TagRow = {
  id: number
  name: string
  color: string | null
  applied?: number
}

export type AttachmentRow = {
  id: number
  filename: string | null
  content_type: string | null
  size: number | null
}

export type AppInfo = {
  version: string
  userData: string
}

export type SendInput = {
  accountId: number
  to: string
  subject: string
  text: string
}

export interface Api {
  listAccounts: () => Promise<AccountRow[]>
  addAccount: (input: AccountInput) => Promise<{ id: number }>
  removeAccount: (id: number) => Promise<{ ok: true }>
  appInfo: () => Promise<AppInfo>
  syncAccount: (accountId: number, folderPath?: string) => Promise<{ added: number }>
  refreshAccount: (accountId: number, folderPath?: string, sinceIso?: string) => Promise<{ added: number; syncedAt: string }>
  listAttachments: (messageId: number) => Promise<AttachmentRow[]>
  downloadAttachment: (id: number) => Promise<{ path: string }>
  listMessages: (accountId?: number, folderPath?: string) => Promise<MessageRow[]>
  searchMessages: (query: string, accountId?: number) => Promise<MessageRow[]>
  listTags: (messageId?: number) => Promise<TagRow[]>
  addTag: (name: string, color: string, messageId?: number) => Promise<{ ok: true }>
  removeTag: (messageId: number, name: string) => Promise<{ ok: true }>
  listByTag: (tagName: string, accountId?: number) => Promise<MessageRow[]>
  getMessage: (id: number) => Promise<MessageRow | null>
  getLayout: () => Promise<unknown | null>
  saveLayout: (layout: unknown) => Promise<{ ok: true }>
  sendMail: (input: SendInput) => Promise<{ ok: true }>
  saveDraft: (input: SendInput) => Promise<{ ok: true }>
  setMessageSeen: (id: number, seen: boolean) => Promise<{ ok: true }>
  archiveMessage: (id: number) => Promise<{ ok: true }>
  snoozeMessage: (id: number, until: string) => Promise<{ ok: true }>
  deleteMessage: (id: number) => Promise<{ ok: true }>
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: Api
  }
}
