import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { getDb } from './db'
import { getSecret, saveSecret } from './store'
import { verifySmtp } from './mail'
import { app } from 'electron'
import { join } from 'path'
import { mkdirSync, readFileSync, copyFileSync, writeFileSync } from 'fs'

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

type AccountRow = {
    id: number
    name: string
    email: string
    imap_host: string
    imap_port : number
    smtp_host: string
    smtp_port: number
    username: string
    created_at: string
}

export function requireTls(host: string, port: number): boolean {
    const isLocal = ['localhost', '127.0.0.1', '::1'].includes(host)
    const secure = port === 993
    if (!isLocal && !secure) {
        throw new Error('TLS is required for non-localhost connections (use port 993)')
    }
    return secure
}

async function serverFolderPath(client: ImapFlow, localPath: string): Promise<string> {
    if (localPath === 'Sent') return (await client.list()).find((b) => b.specialUse === '\\Sent' || /sent/i.test(b.path))?.path ?? 'Sent'
    if (localPath === 'Drafts') return (await client.list()).find((b) => b.specialUse === '\\Drafts' || /draft/i.test(b.path))?.path ?? 'Drafts'    
    if (localPath === 'Spam') return (await client.list()).find((b) => b.specialUse === '\\Junk' || /spam/i.test(b.path))?.path ?? 'Spam'
    return localPath
}

export type AttachmentRow = {
    id: number
    filename: string | null
    content_type: string | null
    size: number | null
}

export async function addAccount(input: AccountInput): Promise<number> {
    const secure = requireTls(input.imapHost.trim(), input.imapPort)
    const user = input.username.trim()
    const pass = input.password.replace(/\s+/g, '')
    const client = new ImapFlow({
        host: input.imapHost.trim(),
        port: input.imapPort,
        secure,
        auth: { user, pass, loginMethod: 'LOGIN' },
        logger: false
    })
    try {
        await client.connect()
        await client.logout()
    } catch (err: unknown) {
        const e = err as { response?: unknown; serverResponseCode?: string; message?: string }
        const detail =
            typeof e.response === 'string'
                ? e.response
                : (e.response as { text?: string } | undefined)?.text || e.serverResponseCode || e.message || String(err)
        const smtp = await verifySmtp({
            host: input.smtpHost,
            port: input.smtpPort,
            user,
            pass
        })
        throw new Error(`IMAP login failed: ${detail} | SMTP: ${smtp} | user=${JSON.stringify(user)} passLen=${pass.length}`, { cause: err })
    }
    const info = getDb()
        .prepare(
            `INSERT INTO accounts (name, email, imap_host, imap_port, smtp_host, smtp_port, username)
            VALUES (@name, @email, @imapHost, @imapPort, @smtpHost, @smtpPort, @username)`
        )
        .run({
            name: input.name,
            email: input.email,
            imapHost: input.imapHost.trim(),
            imapPort: input.imapPort,
            smtpHost: input.smtpHost.trim(),
            smtpPort: input.smtpPort,
            username: user
        })
    const accountId = Number(info.lastInsertRowid)
    saveSecret(`account:${accountId}:password`, pass)
    return accountId
}

function unsnoozeDue(accountId: number): void {
    const inbox = getDb().prepare('SELECT id FROM folders WHERE account_id = ? AND path = ?').get(accountId, 'INBOX') as { id: number } | undefined
    if (!inbox) return
    getDb().prepare(`UPDATE messages SET folder_id = ?, snoozed_until = NULL WHERE account_id = ? AND snoozed_until IS NOT NULL AND snoozed_until <= datetime('now')`).run(inbox.id, accountId)
}

export async function syncAccount(accountId: number, folderPath: string = 'INBOX'): Promise<{ added: number }> {
    const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) as AccountRow | undefined    
    if (!account) throw new Error('Account not found')
    const password = getSecret(`account:${accountId}:password`)
    if(!password) throw new Error('No password stored for account')
    unsnoozeDue(accountId)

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
        const serverPath = await serverFolderPath(client, folderPath)
        const lock = await client.getMailboxLock(serverPath)
        try {
            const mailbox = client.mailbox
            if (!mailbox) throw new Error('INBOX not available')
        const uidValidity = Number(mailbox.uidValidity ?? 0)

            getDb()
                .prepare(
                    `INSERT INTO folders (account_id, path, name, uidvalidity, uidnext)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(account_id, path) DO UPDATE SET uidvalidity=excluded.uidvalidity, uidnext=excluded.uidnext`
                )
            .run(accountId, folderPath, folderPath, uidValidity, Number(mailbox.uidNext ?? 0))

            const folder = getDb()
                .prepare('SELECT id, uidvalidity FROM folders WHERE account_id = ? AND path = ?')
                .get(accountId, folderPath) as { id: number; uidvalidity: number }

            if (folder.uidvalidity !== uidValidity) {
                getDb().prepare('DELETE FROM messages WHERE folder_id = ?').run(folder.id)
                getDb().prepare('UPDATE folders SET uidvalidity = ? WHERE id = ?').run(uidValidity, folder.id)
            }

            const all = await client.search({ all: true }, { uid: true })
            const uids = ((all as number[]) || []).slice(-200).reverse()
            if (uids.length === 0) return { added: 0 }

            const existing = new Set(
                (
                    getDb()
                        .prepare('SELECT uid FROM messages WHERE account_id = ? AND uidvalidity = ?')
                        .all(accountId, uidValidity) as { uid: number }[]
                ).map((r) => r.uid)
            )
            const toFetch = uids.filter((u) => !existing.has(u))
            if (toFetch.length === 0) return { added: 0 }

            const insertMsg = getDb().prepare(`
                INSERT OR IGNORE INTO messages
                    (account_id, folder_id, uid, uidvalidity, message_id, subject, from_name, from_address, to_address, date, snippet, body_text, body_html, flags, seen)
                VALUES
                    (@account_id, @folder_id, @uid, @uidvalidity, @message_id, @subject, @from_name, @from_address, @to_address, @date, @snippet, @body_text, @body_html, @flags, @seen)    
            `)
            const insertAtt = getDb().prepare(`
                INSERT INTO attachments (message_id, filename, content_type, size, content_id)
                VALUES (@message_id, @filename, @content_type, @size, @content_id)
            `)

            for await (const msg of client.fetch(
                toFetch,
                    { uid: true, flags: true, envelope: true, source: true },
                    { uid: true }
            )) {
                if (!msg.source) continue
                const parsed = await simpleParser(msg.source)
                const flags = Array.from(msg.flags || [])
                const seen = flags.includes('\\Seen') ? 1 : 0
                const from = parsed.from?.value?.[0]
                const bodyText = parsed.text || ''
                const snippet = bodyText.replace(/\s+/g, ' ').trim().slice(0, 200)
                const res = insertMsg.run({
                    account_id: accountId,
                    folder_id: folder.id,
                    uid: msg.uid,
                    uidvalidity: uidValidity,
                    message_id: parsed.messageId || null,
                    subject: parsed.subject || '(no subject)',
                    from_name: from?.name || from?.address || '',
                    from_address: from?.address || '',
                    to_address: msg.envelope?.to?.map((v) => v.address).join(', ') || null,
                    date: parsed.date ? parsed.date.toISOString() : null,
                    snippet,
                    body_text: bodyText,
                    body_html: typeof parsed.html === 'string' ? parsed.html : null,
                    flags: JSON.stringify(flags),
                    seen
                })
                if (res.changes > 0) {
                    added++
                    const messageRowId = Number(res.lastInsertRowid)
                    for (const att of parsed.attachments || []) {
                        const attRes = insertAtt.run({
                            message_id: messageRowId,
                            filename: att.filename || null,
                            content_type: att.contentType || null,
                            size: att.size || null,
                            content_id: att.contentId || null
                        })
                        if (att.content) {
                            const dir = join(app.getPath('userData'), 'attachments')
                            mkdirSync(dir, { recursive: true })
                            writeFileSync(join(dir, String(Number(attRes.lastInsertRowid))), att.content)
                        }
                    }
                }
            }
        } finally {
            lock.release()
        }
    } finally {
        await client.logout().catch(() => {})
    }
    return { added }
}

export async function refreshAccount(accountId: number, folderPath: string, sinceIso: string): Promise<{ added: number; syncedAt: string }> {
    const syncedAt = new Date().toISOString()
    const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) as AccountRow | undefined
    if (!account) throw new Error('Account not found')
    const password = getSecret(`account:${accountId}:password`)
    if (!password) throw new Error('No password stored for account')
    unsnoozeDue(accountId)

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
        const serverPath = await serverFolderPath(client, folderPath)
        const lock = await client.getMailboxLock(serverPath)
        try {
            const mailbox = client.mailbox
            if (!mailbox) throw new Error('INBOX not available')
            const uidValidity = Number(mailbox.uidValidity ?? 0)
            getDb()
                .prepare(
                    `INSERT INTO folders (account_id, path, name, uidvalidity, uidnext)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(account_id, path) DO UPDATE SET uidvalidity=excluded.uidvalidity, uidnext=excluded.uidnext`
                )
                .run(accountId, folderPath, folderPath, uidValidity, Number(mailbox.uidNext ?? 0))
            const folder = getDb()
                .prepare('SELECT id, uidvalidity FROM folders WHERE account_id = ? AND path = ?')
                .get(accountId, folderPath) as { id: number; uidvalidity: number }
            if (folder.uidvalidity !== uidValidity) {
                getDb().prepare('DELETE FROM messages WHERE folder_id = ?').run(folder.id)
                getDb().prepare('UPDATE folders SET uidvalidity = ? WHERE id = ?').run(uidValidity, folder.id)
            }
            const since = sinceIso ? (() => { const d = new Date(new Date(sinceIso).getTime() - 5 * 60 * 1000); d.setHours(0, 0, 0, 0); return d})() : new Date(0)
            const found = (await client.search({ since }, { uid: true })) as number[] | undefined
            const uids = ((found as number[]) || []).slice(-50).reverse()
            if (uids.length > 0) {
                const existing = new Set(
                    (
                        getDb()
                            .prepare('SELECT uid FROM messages WHERE account_id = ? AND uidvalidity = ?')
                            .all(accountId, uidValidity) as { uid: number }[]
                    ).map((r) => r.uid)
                )
                const toFetch = uids.filter((u) => !existing.has(u))
                if (toFetch.length > 0) {
                    const insertMsg = getDb().prepare(`
                        INSERT OR IGNORE INTO messages
                            (account_id, folder_id, uid, uidvalidity, message_id, subject, from_name, from_address, to_address, date, snippet, body_text, body_html, flags, seen)
                            
                        
                        VALUES
                            (@account_id, @folder_id, @uid, @uidvalidity, @message_id, @subject, @from_name, @from_address, @to_address, @date, @snippet, @body_text, @body_html, @flags, @seen)    
                    `)
                    const insertAtt = getDb().prepare(`
                        INSERT INTO attachments (message_id, filename, content_type, size, content_id)
                        
                        VALUES (@message_id, @filename, @content_type, @size, @content_id)
                        
                    `)
                    for await (const msg of client.fetch(
                        toFetch,
                        { uid: true, flags: true, envelope: true, source: true },
                        { uid: true }
                    )) {
                        if (!msg.source) continue
                        const parsed = await simpleParser(msg.source)
                        const flags = Array.from(msg.flags || [])
                        const seen = flags.includes('\\Seen') ? 1 : 0
                        const from = parsed.from?.value?.[0]
                        const bodyText = parsed.text || ''
                        const snippet = bodyText.replace(/\s+/g, ' ').trim().slice(0, 200)
                        const res = insertMsg.run({
                            account_id: accountId,
                            folder_id: folder.id,
                            uid: msg.uid,
                            uidvalidity: uidValidity,
                            message_id: parsed.messageId || null,
                            subject: parsed.subject || '(no subject)',
                            from_name: from?.name || from?.address || '',
                            from_address: from?.address || '',
                            to_address: msg.envelope?.to?.map((v) => v.address).join(', ') || null,
                            date: parsed.date ? parsed.date.toISOString() : null,
                            snippet,
                            body_text: bodyText,
                            body_html: typeof parsed.html === 'string' ? parsed.html : null,
                            flags: JSON.stringify(flags),
                            seen
                        })
                        if (res.changes > 0) {
                            added++
                            const messageRowId = Number(res.lastInsertRowid)
                            for (const att of parsed.attachments || []) {
                                const attRes = insertAtt.run({
                                    message_id: messageRowId,
                                    filename: att.filename || null,
                                    content_type: att.contentType || null,
                                    size: att.size || null,
                                    content_id: att.contentId || null
                                })
                                if (att.content) {
                                    const dir = join(app.getPath('userData'), 'attachments')
                                    mkdirSync(dir, { recursive: true })
                                    writeFileSync(join(dir, String(Number(attRes.lastInsertRowid))), att.content)
                                }
                            }
                        }
                    }
                }
            }
        } finally {
            lock.release()
        }
    } finally {
        await client.logout().catch(() => {})
    }
    return { added, syncedAt }
}

export async function setMessageSeen(messageId: number, seen: boolean): Promise<{ ok: true }> {
    const row = getDb()
        .prepare(
            `SELECT m.id, m.uid, m.account_id, f.path as folder_path
            FROM messages m JOIN folders f ON f.id = m.folder_id
            WHERE m.id = ?`
        )
        .get(messageId) as { id: number; uid: number; account_id: number; folder_path: string } | undefined
    if (!row) throw new Error('Message not found')
    if (row.folder_path === 'Archive' || row.folder_path === 'Trash') {
        getDb().prepare('UPDATE messages SET seen = ? WHERE id = ?').run(seen ? 1 : 0, messageId)
        return { ok: true }
    } 
    const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(row.account_id) as AccountRow | undefined    
    if (!account) throw new Error('Account not found')
    const password = getSecret(`account:${row.account_id}:password`)
    if (!password) throw new Error('No password stored for account')

    const secure = requireTls(account.imap_host, account.imap_port)
    const client = new ImapFlow({
        host: account.imap_host,
        port: account.imap_port,
        secure,
        auth: { user: account.username, pass: password },
        logger: false
    })
    await client.connect()
    try {
        const lock = await client.getMailboxLock(await serverFolderPath(client, row.folder_path))
        try {
            if (seen) await client.messageFlagsAdd({ uid: String(row.uid) }, ['\\Seen'], { uid: true })
            else await client.messageFlagsRemove({ uid: String(row.uid) }, ['\\Seen'], { uid: true })
        } finally {
            lock.release()
        }
    } finally {
        await client.logout().catch(() => {})
    }

    getDb().prepare('UPDATE messages SET seen = ? WHERE id = ?').run(seen ? 1 : 0, messageId)
    return { ok: true }
}

export async function archiveMessage(messageId: number): Promise<{ ok: true }> {
    const row = getDb()
        .prepare(
            `SELECT m.id, m.uid, m.account_id, f.path as folder_path
            FROM messages m JOIN folders f ON f.id = m.folder_id
            WHERE m.id = ?`
        )
        .get(messageId) as { id: number; uid: number; account_id: number; folder_path: string } | undefined
    if (!row) throw new Error('Message not found')
    if (row.folder_path === 'Archive' || row.folder_path === 'Trash') {
        getDb().prepare(`INSERT INTO folders (account_id, path, name) VALUES (?, 'Archive', 'Archive') ON CONFLICT(account_id, path) DO NOTHING`).run(row.account_id)
        const f = getDb().prepare('SELECT id FROM folders WHERE account_id = ? AND path = ?').get(row.account_id, 'Archive') as { id: number }
        getDb().prepare('UPDATE messages SET folder_id = ? WHERE id = ?').run(f.id, messageId)
        return { ok: true }
    }
    const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(row.account_id) as AccountRow | undefined    
    if (!account) throw new Error('Account not found')
    const password = getSecret(`account:${row.account_id}:password`)
    if (!password) throw new Error('No password stored for account')
    
    const secure = requireTls(account.imap_host, account.imap_port)
    const client = new ImapFlow({
        host: account.imap_host,
        port: account.imap_port,
        secure,
        auth: { user: account.username, pass: password },
        logger: false
    })
    await client.connect()
    try {
        const lock = await client.getMailboxLock(await serverFolderPath(client, row.folder_path))
        try {
            await client.messageFlagsRemove({ uid: String(row.uid) }, ['\\Inbox'], { uid: true })
        } finally {
            lock.release()
        }
    } finally {
        await client.logout().catch(() => {})
    }

    getDb().prepare(`INSERT INTO folders (account_id, path, name) VALUES (?, 'Archive', 'Archive') ON CONFLICT(account_id, path) DO NOTHING`).run(row.account_id)
    const archiveFolder = getDb().prepare('SELECT id FROM folders WHERE account_Id = ? AND path = ?').get(row.account_id, 'Archive') as { id: number }
    getDb().prepare('UPDATE messages SET folder_id = ? WHERE id = ?').run(archiveFolder.id, messageId)
    return { ok: true }
}

export async function snoozeMessage(messageId: number, until: string): Promise<{ ok: true }> {
    const row = getDb()
        .prepare(
            `SELECT m.id, m.uid, m.account_id, f.path as folder_path
            FROM messages m JOIN folders f ON f.id = m.folder_id
            WHERE m.id = ?`
        )
        .get(messageId) as { id: number; uid: number; account_id: number; folder_path: string } | undefined
    if (!row) throw new Error('Message not found')
    if (row.folder_path === 'INBOX') {
        const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(row.account_id) as AccountRow | undefined
        if (!account) throw new Error('Account not found')
        const password = getSecret(`account:${row.account_id}:password`)
        if (!password) throw new Error('No password stored for account')
        const client = new ImapFlow({
            host: account.imap_host,
            port: account.imap_port,
            secure: requireTls(account.imap_host, account.imap_port),
            auth: { user: account.username, pass: password },
            logger: false
        })
        await client.connect()
        try {
            const lock = await client.getMailboxLock(await serverFolderPath(client, row.folder_path))
            try {
                await client.messageFlagsRemove({ uid: String(row.uid) }, ['\\Inbox'], { uid: true })
            } finally {
                lock.release()
            }
        } finally {
            await client.logout().catch(() => {})
        }
    }
    getDb().prepare(`INSERT INTO folders (account_id, path, name) VALUES (?, 'Snoozed', 'Snoozed') ON CONFLICT(account_id, path) DO NOTHING`).run(row.account_id)
    const f = getDb().prepare('SELECT id FROM folders WHERE account_id = ? AND path = ?').get(row.account_id, 'Snoozed') as { id: number }
    getDb().prepare('UPDATE messages SET folder_id = ?, snoozed_until = ? WHERE id = ?').run(f.id, until, messageId)
    return { ok: true }
}

export async function deleteMessage(messageId: number): Promise<{ ok: true }> {
    const row = getDb()
        .prepare(
            `SELECT m.id, m.uid, m.account_id, f.path as folder_path
            FROM messages m JOIN folders f ON f.id = m.folder_id
            WHERE m.id = ?`
        )
        .get(messageId) as { id: number; uid: number; account_id: number; folder_path: string } | undefined
    if (!row) throw new Error('Message not found')
    if (row.folder_path === 'Archive' || row.folder_path === 'Trash') {
        getDb().prepare(`INSERT INTO folders (account_id, path, name) VALUES (?, 'Trash', 'Trash') ON CONFLICT(account_id, path) DO NOTHING`).run(row.account_id)
        const f = getDb().prepare('SELECT id FROM folders WHERE account_id = ? AND path = ?').get(row.account_id, 'Trash') as { id: number }
        getDb().prepare('UPDATE messages SET folder_id = ? WHERE id = ?').run(f.id, messageId)
        return { ok: true }
    }
    const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(row.account_id) as AccountRow | undefined
    if (!account) throw new Error('Account not found')
    const password = getSecret(`account:${row.account_id}:password`)
    if (!password) throw new Error('No password is stored for account')

    const secure = requireTls(account.imap_host, account.imap_port)
    const client = new ImapFlow({
        host: account.imap_host,
        port: account.imap_port,
        secure,
        auth: { user: account.username, pass: password },
        logger: false
    })
    await client.connect()
    try {
        const list = await client.list()
        const trash = list.find((b) => b.specialUse === '\\Trash')
        const lock = await client.getMailboxLock(await serverFolderPath(client, row.folder_path))
        try {
            if (trash) {
                await client.messageMove(String(row.uid), trash.path, { uid: true })
            } else {
                await client.messageDelete(String(row.uid), { uid: true })
            }
        } finally {
            lock.release()
        }

    } finally {
        await client.logout().catch(() => {})
    }

    getDb().prepare(`INSERT INTO folders (account_id, path, name) VALUES (?, 'Trash', 'Trash') ON CONFLICT(account_id, path) DO NOTHING`).run(row.account_id)
    const trashFolder = getDb().prepare(`SELECT id FROM folders WHERE account_id = ? AND path = ?`).get(row.account_id, 'Trash') as { id: number }
    getDb().prepare('UPDATE messages SET folder_id = ? WHERE id = ?').run(trashFolder.id, messageId)
    return { ok: true }
}

export async function downloadAttachment(id: number): Promise<{ path: string }> {
    const att = getDb().prepare('SELECT * FROM attachments WHERE id = ?').get(id) as { id: number; filename: string | null; content_type: string | null } | undefined
    if (!att) throw new Error('Attachment not found')
    const src = join(app.getPath('userData'), 'attachments', String(id))
    const name = (att.filename || `attachment-${id}`).replace(/[\\/:*?"<>|]/g, '_')
    const dest = join(app.getPath('downloads'), name)
    try {
        copyFileSync(src, dest)
    } catch {
        readFileSync(src)
        throw new Error('Attachment file missing. Resync the folder to fetch it again.')
    }
    return { path: dest }
}