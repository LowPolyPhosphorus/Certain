import { app, ipcMain } from 'electron'
import { getDb } from './db'
import { deleteSecret } from './store'
import { addAccount, syncAccount, setMessageSeen, archiveMessage, deleteMessage, snoozeMessage, downloadAttachment, refreshAccount } from './imap'
import { saveDraft, sendMail } from './mail'

export function registerIpc(): void {
    ipcMain.handle('accounts:list', () => {
        return getDb()
            .prepare('SELECT id, name, email, imap_host, imap_port, username FROM accounts ORDER BY id DESC')
            .all()
    })

    ipcMain.handle('accounts:add', async (_e, input) => {
        const id = await addAccount(input)
        return { id }
    })

    ipcMain.handle('accounts:remove', async (_e, id: number) => {
        getDb().prepare('DELETE FROM accounts WHERE id = ?').run(id)
        deleteSecret(`account:${id}:password`)
        return { ok: true }
    })

    ipcMain.handle('app:info', async () => {
        return { version: app.getVersion(), userData: app.getPath('userData') }
    })

    ipcMain.handle('mail:sync', async (_default, accountId: number, folderPath?: string) => {
        return await syncAccount(accountId, folderPath)
    })

    ipcMain.handle('mail:refresh', async (_default, accountId: number, folderPath: string | undefined, sinceIso: string) => {
        return await refreshAccount(accountId, folderPath ?? 'INBOX', sinceIso)
    })

    ipcMain.handle('messages:list', (_e, accountId?: number, folderPath?: string) => {
        if (folderPath && accountId) {
            return getDb()
                .prepare(
                    `SELECT m.id, m.subject, m.from_name, m.from_address, m.date, m.snippet, m.seen, m.account_id
                    FROM messages m JOIN folders f ON f.id = m.folder_id
                    WHERE f.path = ? AND m.account_id = ? ORDER BY m.date DESC LIMIT 200`
                )
                .all(folderPath, accountId)
        }
        if (folderPath) {
            return getDb()
                .prepare(
                    `SELECT m.id, m.subject, m.from_name, m.from_address, m.date, m.snippet, m.seen, m.account_id
                    FROM messages m JOIN folders f ON f.id = m.folder_id
                    WHERE f.path = ? ORDER BY m.date DESC LIMIT 200`
                )
                .all(folderPath)
        }
        if (accountId) {
            return getDb()
                .prepare(
                    `SELECT m.id, m.subject, m.from_name, m.from_address, m.date, m.snippet, m.seen, m.account_id
                    FROM messages m WHERE m.account_id = ? ORDER BY m.date DESC LIMIT 200`
                )
                .all(accountId)
        }
        return getDb()
            .prepare(
                `SELECT m.id, m.subject, m.from_name, m.from_address, m.date, m.snippet, m.seen, m.account_id
                FROM messages m ORDER BY m.date DESC LIMIT 200`
            )
            .all()
    })

    ipcMain.handle('messages:search', (_e, query: string, accountId?: number) => {
        const match = query.split(/\s+/).filter(Boolean).map((w) => `"${w.replace(/"/g, '')}"`).join(' AND ')
        if (!match) return []
        if (accountId) {
            return getDb()
                .prepare(
                    `SELECT m.id, m.subject, m.from_name, m.from_address, m.date, m.snippet, m.seen, m.account_Id
                    FROM messages_fts f JOIN messages m ON m.id = f.rowid
                    WHERE messages_fts MATCH ? AND m.account_id = ? ORDER BY m.date DESC LIMIT 200`
                )
                .all(match, accountId)
        }
        return getDb()
            .prepare(
                `SELECT m.id, m.subject, m.from_name, m.from_address, m.date, m.snippet, m.seen, m.account_id
                FROM messages_fts f JOIN messages m ON m.id = f.rowid
                WHERE messages_fts MATCH ? ORDER BY m.date DESC LIMIT 200`
            )
            .all(match)
    })

    ipcMain.handle('messages:get', (_e, id: number) => {
        return getDb().prepare('SELECT * FROM messages WHERE id = ?').get(id)
    })

    ipcMain.handle('attachments:list', (_e, messageId: number) => {
        return getDb().prepare('SELECT id, filename, content_type, size FROM attachments WHERE message_id = ? ORDER BY id').all(messageId)
    })

    ipcMain.handle('attachments:download', async (_e, id: number) => {
        return await downloadAttachment(id)
    })

    ipcMain.handle('layout:get', () => {
        const row = getDb().prepare("SELECT value FROM settings WHERE key = 'layout'").get() as
            | { value: string }
            | undefined
        return row ? JSON.parse(row.value) : null
    })

    ipcMain.handle('layout:save', (_e, layout: unknown) => {
        getDb()
            .prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('layout', ?)")
            .run(JSON.stringify(layout))
        return { ok: true }
    })

    ipcMain.handle('mail:send', async (_default, input) => {
        return await sendMail(input)
    })

    ipcMain.handle('mail:saveDraft', async (_default, input) => {
        return await saveDraft(input)
    })
    
    ipcMain.handle('messages:setSeen', async (_default, id: number, seen: boolean) => {
        return await setMessageSeen(id, seen)
    })

    ipcMain.handle('messages:archive', async (_default, id: number) => {
        return await archiveMessage(id)
    })

    ipcMain.handle('messages:snooze', async (_default, id: number, until: string) => {
        return await snoozeMessage(id, until)
    })

    ipcMain.handle('messages:delete', async (_default, id: number) => {
        return await deleteMessage(id)
    })

    ipcMain.handle('tags:list', (_e, messageId?: number) => {
        return getDb()
            .prepare(`SELECT t.id, t.name, t.color, MAX(CASE WHEN mt.message_id = ? THEN 1 ELSE 0 END) as applied FROM tags T LEFT JOIN message_tags mt ON mt.tag_id = t.id GROUP BY t.id ORDER BY t.name`)
            .all(messageId ?? -1)
    })

    ipcMain.handle('tags:add', (_e, name: string, color: string, messageId?: number) => {
        getDb().prepare(`INSERT INTO tags (name, color) VALUES (?, ?) ON CONFLICT(name) DO NOTHING`).run(name, color)
        if (messageId) {
            const tag = getDb().prepare('SELECT id FROM tags WHERE name = ?').get(name) as { id: number }
            getDb().prepare('INSERT OR IGNORE INTO message_tags (message_id, tag_id) VALUES (?, ?)').run(messageId, tag.id)
        }
        return { ok: true }
    })

    ipcMain.handle('tags:remove', (_e, messageId: number, name: string) => {
        getDb().prepare('DELETE FROM message_tags WHERE message_id = ? AND tag_id = (SELECT id FROM tags WHERE name = ?)').run(messageId, name)
        return { ok: true }
    })
    
    ipcMain.handle('messages:listByTag', (_e, tagName: string, accountId?: number) => {
        const where = accountId ? 't.name = ? AND m.account_id = ?' : 't.name = ?'
        const params = accountId ? [tagName, accountId] : [tagName]
        return getDb()
            .prepare(`SELECT m.id, m.subject, m.from_name, m.from_address, m.date, m.snippet, m.seen, m.account_id FROM messages m JOIN message_tags mt ON mt.message_id = m.id JOIN tags t ON t.id = mt.tag_id WHERE ${where} ORDER BY m.date DESC LIMIT 200`)
            .all(...params)
    })
}