import { ipcMain } from 'electron'
import { getDb } from './db'
import { addAccount, syncAccount, setMessageSeen, archiveMessage, deleteMessage } from './imap'
import { sendMail } from './mail'
import _default from 'mailparser'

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

    ipcMain.handle('mail:sync', async (_e, accountId: number) => {
        return await syncAccount(accountId)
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
                FROM message_fts f JOIN messages m ON m.id = f.rowid
                WHERE messages_fts MATCH ? ORDER BY m.date DESC LIMIT 200`
            )
            .all(match)
    })

    ipcMain.handle('messages:get', (_e, id: number) => {
        return getDb().prepare('SELECT * FROM messages WHERE id = ?').get(id)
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
    
    ipcMain.handle('messages:setSeen', async (_default, id: number, seen: boolean) => {
        return await setMessageSeen(id, seen)
    })

    ipcMain.handle('messages:archive', async (_default, id: number) => {
        return await archiveMessage(id)
    })

    ipcMain.handle('messages:delete', async (_default, id: number) => {
        return await deleteMessage(id)
    })
}