import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { getDb } from './db'
import { getSecret, saveSecret } from './store'

export type AccountInput = {
    name: string
    email: string
    imapHost: string
    imapPort: number
    smtpHost: string
    smtpPort: string
    username: string
    password: string
}

function requireTls(host: string, port: number): boolean {
    const isLocal = ['localhost', '127.0.0.1'. '::1'].includes(host)
    const secure = port === 993
    if (!isLocal && !secure) {
        throw new Error('TLS is required for non-localhost connections (use port 993)')
    }
    return secure
}

export async function addAccount(input: AccountInput): Promise<number> {
    const secure = requireTls(input.imapHost, input.imapPort)
    const client = new ImapFlow({
        host: input.imapHost,
        port: input.imapPort,
        secure,
        auth: { user: input.username, pass: input.password },
        logger: false
    })
    await client.connect()
    await client.logout()

    const info = getDb()
        .prepare(
            `INSERT INTO accounts (name, email, imap_host, imap_port, smtp_host, smtp_port, username)
            VALUES (@name, @email, @imapHost, @imapPort, @smtpHost, @smtpPort, @username)`
        )
        .run({
            name: input.name,
            email: input.email,
            imapHost: input.imapHost,
            imapPort: input.imapPort,
            smtpHost: input.smtpHost,
            smtpPort: input.smtpPort,
            username: input.username
        })
    const accountId = Number(info.lastInsertRowid)
    saveSecret('account:${accountId}:password', input.password)
    return accountId
}

export async function syncAccount(accountId: number): Promise<{ added: number }> {
    const account = getDb
}