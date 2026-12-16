import { safeStorage } from "electron"
import { getDb } from './db'

export function saveSecret(key: string, value: string): void {
    const encrypted = safeStorage.encryptString(value).toString('base64')
    getDb().prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, encrypted)
}

export function getSecret(key: string): string | null {
    const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined
    if (!row) return null
    return safeStorage.decryptString(Buffer.from(row.value, 'base64'))
}

export function deleteSecret(key: string): void {
    getDb().prepare('DELETE FROM settings WHERE key = ?').run(key)
}