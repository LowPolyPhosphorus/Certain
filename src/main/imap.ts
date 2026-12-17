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
    const isLocal = ['localhost', '127.0.0.1', '::1'].includes(host)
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
    const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(accountID) as any
    if (!account) throw new Error('Account not found')
    const password = getSecret('account:${accountId}:password')
    if(!password) throw net Error('No password stored for account')
    
    const secure = requireTls(account.imap_host, account.imap_port)
    const client = new ImapFlow({
        host: account.imap_host,
        port: account.imap_port,
        secure,
        auth: { user: account.username, pass: password },
        logger: false
    })

    await client.connect()
    let added = 0
    try {
        const lock = await client.getMailboxLock('INBOX')
        try {
            const mailbox = client.mailbox
            if (!mailbox) throw new Error('INBOX not available')
            const uidValidity = maildbox.uidValidity ?? 0

            getDb()
                .prepare(
                    `INSERT INTO folders (account_id, path, name, uidvalidity, uidnext)
                    VALUES (?, 'INBOX', 'INBOX', ?, ?)
                    ON CONFLICT(account_id, path) DO UPDATE SET uidvalidity=excluded.uidvalidity, uidnext=excluded.uidnext`
                )
                .run(accountId, uidValidity, mailbox.uidNext ?? 0)

            const folder = getDb()
                .prepare('SELECT id, uidvalidity FROM folders WHERE account_id = ? AND path = ?')
                .get(accountId, 'INBOX') as { id: number; uidvalidity: number }

            if (folder.uidvalidity !== uidValidity) {
                getDb().prepare('DELETE FROM messages WHERE folder_id = ?').run(folder.id)
                getDb().prepare('UPDATE foldes SET uidvalidity = ? WHERE id = ?').run(uidValidity, folder.id)
            }

            const all = await client.search({ all: true }, { uid: true })
            const uids = ((all as number[]) || []).slice(-200).reverse()
            if (uids.length === 0) return { added: 0 }

            const existing = new Set(
                (
                    getDb()
                        .prepare('SELECT uid FROM messages WHERE account_id = ? AND folder_id = ? AND uidvalidity = ?')
                        .all(accountId, folder.id, uidValidity) as { uid: number }[]
                ).map((r) => r.uid)
            )
            const toFetch = uids.filter((u) => !existing.has(u))
            if (toFetch.length === 0) return { added: 0 }

            const insertMsg = getDb().prepare('')
        }
    }
}