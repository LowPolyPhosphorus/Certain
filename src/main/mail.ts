import nodemailer from "nodemailer";
import { getDb } from './db'
import { getSecret } from "./store";
import { ImapFlow } from 'imapflow'
import { requireTls } from './imap'

export type SendInput = {
    accountId: number
    to: string
    subject: string
    text: string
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

export async function verifySmtp(input: {
    host: string
    port: number
    user: string
    pass: string
}): Promise<string> {
    const transporter = nodemailer.createTransport({
        host: input.host.trim(),
        port: Number(input.port),
        secure: Number(input.port) === 465,
        auth: { user: input.user.trim(), pass: input.pass.replace(/\s+/g, '') }
    })
    try {
        await transporter.verify()
        return 'ok'
    } catch (err: unknown) {
        const e = err as { message?: string }
        return e.message || String(err)
    }
}

async function appendCopy(account: AccountRow, password: string, raw: Buffer, kind: 'Sent' | 'Drafts'): Promise<void> {
    const client = new ImapFlow({
        host: account.imap_host,
        port: Number(account.imap_port),
        secure: requireTls(account.imap_host, Number(account.imap_port)),
        auth: { user: account.username, pass: password },
        logger: false
    })
    await client.connect()
    try {
        const boxes = await client.list()
        const mailbox = kind === 'Sent'
            ? boxes.find((b) => b.specialUse === '\\Sent' || /sent/i.test(b.path))
            : boxes.find((b) => b.specialUse === '\\Drafts' || /drafts/i.test(b.path))
        if (mailbox) await client.append(mailbox.path, raw, kind === 'Sent' ? ['\\Seen'] : [])
    } finally {
        await client.logout().catch(() => {})
    }
}

export async function sendMail(input: SendInput): Promise<{ ok: true }> {
    const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(input.accountId) as AccountRow | undefined
    if (!account) throw new Error('Account not found')
    const password = getSecret(`account:${input.accountId}:password`)
    if(!password) throw new Error('No password stored for account')

    const isLocal = ['localhost', '127.0.0.1', '::1'].includes(account.smtp_host)
    const secure = Number(account.smtp_port) === 465
    const transporter = nodemailer.createTransport({
        host: account.smtp_host,
        port: Number(account.smtp_port),
        secure,
        auth: { user: account.username, pass: password },
        tls: isLocal ? { rejectUnauthorized: false } : undefined
    })

    const message = { from: account.email, to: input.to, subject: input.subject, text: input.text }
    const streamTransporter = nodemailer.createTransport({ streamTransport: true, buffer: true })
    const built = await streamTransporter.sendMail(message)
    await transporter.sendMail(message)

    try {
        await appendCopy(account, password, built.message as Buffer, 'Sent')
    } catch (err) {
        console.error('Failed to save Sent copy', err)
    }

    return { ok: true }
}

export async function saveDraft(input: SendInput): Promise<{ ok: true }> {
    const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(input.accountId) as AccountRow | undefined
    if (!account) throw new Error('Account not found')
    const password = getSecret(`account:${input.accountId}:password`)
    if (!password) throw new Error('No password stored for account')
    const streamTransporter = nodemailer.createTransport({ streamTransport: true, buffer: true })
    const built = await streamTransporter.sendMail({ from: account.email, to: input.to, subject: input.subject, text: input.text })
    await appendCopy(account, password, built.message as Buffer, 'Drafts')
    return { ok: true }
}