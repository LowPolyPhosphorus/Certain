import nodemailer from "nodemailer";
import { getDb } from './db'
import { getSecret } from "./store";

export type SendInput = {
    accountId: number
    to: string
    subject: string
    text: string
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
    } catch (err: any) {
        return err?.message || String(err)
    }
}

export async function sendMail(input: SendInput): Promise<{ ok: true }> {
    const account = getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(input.accountId) as any
    if (!account) throw new Error('Account not found')
    const password = getSecret(`account:${input.accountId}.password`)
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

    await transporter.sendMail({
        from: account.email,
        to: input.to,
        subject: input.subject,
        text: input.text
    })

    return { ok: true }
}