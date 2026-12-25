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
  snippet: string
  seen: number
  account_id: number
  body_html?: string | null
  body_text?: string | null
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
  syncAccount: (accountId: number) => Promise<{ added: number }>
  listMessages: (accountId?: number, folderPath?: string) => Promise<MessageRow[]>
  searchMessages: (query: string, accountId?: number) => Promise<MessageRow[]>
  getMessage: (id: number) => Promise<MessageRow | null>
  getLayout: () => Promise<unknown | null>
  saveLayout: (layout: unknown) => Promise<{ ok: true }>
  sendMail: (input: SendInput) => Promise<{ ok: true }>
  setMessageSeen: (id: number, seen: boolean) => Promise<{ ok: true }>
  archiveMessage: (id: number) => Promise<{ ok: true }>
  deleteMessage: (id: number) => Promise<{ ok: true }>
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: Api
  }
}
