import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'

let db: Database.Database

export function getDb(): Database.Database {
    if (!db) throw new Error('db not initialized')
    return db
}

export function initDb(): Database.Database {
    const path = join(app.getPath('userData'), 'certain.db')
    db = new Database(path)
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    db.exec(`
        CREATE TABLE IF NOT EXISTS accounts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            imap_host TEXT NOT NULL,
            imap_port INTEGER NOT NULL,
            smtp_host TEXT NOT NULL,
            smtp_port INTEGER NOT NULL,
            username TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS folders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            path TEXT NOT NULL,
            name TEXT NOT NULL,
            uidvalidity INTEGER,
            uidnext INTEGER,
            UNIQUE(account_id, path)
        );
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
            uid INTEGER NOT NULL,
            uidvalidity INTEGER NOT NULL,
            message_id TEXT,
            subject TEXT,
            from_name TEXT,
            from_address TEXT,
            date TEXT,
            snippet TEXT,
            body_text TEXT,
            body_html TEXT,
            flags TEXT NOT NULL DEFAULT '[]',
            seen INTEGER NOT NULL DEFAULT 0,
            UNIQUE(account_id, folder_id, uidvalidity, uid)
        );
        CREATE TABLE IF NOT EXISTS attachments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
            filename TEXT,
            content_type TEXT,
            size INTEGER,
            content_id TEXT
        );
        CREATE TABLE IF NOT EXISTS tags (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            color TEXT
        );
        CREATE TABLE IF NOT EXISTS message_tags (
            message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
            tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
            PRIMARY KEY (message_id, tag_id)
        );
        CREATE TABLE IF NOT EXISTS views (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            config TEXT NOT NULL DEFAULT '{}'
        );
        CREATE TABLE IF NOT EXISTS profiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            layout TEXT NOT NULL DEFAULT '{}',
            theme TEXT NOT NULL DEFAULT 'default',
            is_default INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS profile_accounts (
            profile_id INTEGER NOT NULL REFERENCES profiles(id) on DELETE CASCADE,
            account_id INTEGER NOT NULL REFERENCES accounts(id) on DELETE CASCADE,
            PRIMARY KEY (profile_id, account_id)
        );
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
            subject, from_name, from_address, body_text,
            content='messages', content_rowid='id'
        );
        CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
            INSERT INTO messages_fts(rowid, subject, from_name, from_address, body_text)
            VALUES (new.id, new.subject, new.from_name, new.from_address, new.body_text);
        END;
        CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
            INSERT INTO messages_fts(messages_fts, rowid, subject, from_name, from_address, body_text)
            VALUES ('delete', old.id, old.subject, old.from_name, old.from_address, old.body_text);
        END;
        CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
            INSERT INTO messages_fts(messages_fts, rowid, subject, from_name, from_address, body_text)
            VALUES('delete', old.id, old.subject, old.from_name, old.from_address, old.body_text);
            INSERT INTO messages_fts(rowid, subject, from_name, from_address, body_text)
            VALUES (new.id, new.subject, new.from_name, new.from_address, new.body_text);
        END;
        `)
        try {
            db.exec('ALTER TABLE messages ADD COLUMN to_address TEXT')
        } catch {
            // column exists
        }
        try {
            db.exec('ALTER TABLE messages ADD COLUMN snoozed_until TEXT')
        } catch {
            // column exists 
        }
        return db
}