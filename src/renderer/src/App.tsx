import { useEffect, useState } from 'react'
import { Mosaic, MosaicWindow } from 'react-mosaic-component'
import type { MosaicNode } from 'react-mosaic-component'
import type { AccountRow, MessageRow } from '../../preload/index.d'
import { ref } from 'process'

type PanelId = 'accounts' | 'inbox' | 'message'

const TITLE: Record<PanelId, string> = {
  accounts: 'Accounts',
  inbox: 'Inbox',
  message: 'Message'
}

const DEFAULT_LAYOUT: MosaicNode<PanelId> = {
  type: 'split',
  direction: 'row',
  children: [
    'accounts',
    {
      type: 'split',
      direction: 'row',
      children: ['inbox', 'message'],
      splitPercentages: [45, 45]
    }
  ],
  splitPercentages: [20, 80]
}

const emptyForm = {
  name: '',
  email: '',
  imapHost: '',
  imapPort: 993,
  smtpHost: '',
  smtpPort: 587,
  username: '',
  password: ''
}

function App(): React.JSX.Element {
  const [layout, setLayout] = useState<MosaicNode<PanelId> | null>(null)
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [messages, setMessages] = useState<MessageRow[]>([])
  const [selected, setSelected] = useState<MessageRow | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [status, setStatus] = useState('Ready')
  const [busy, setBusy] = useState(false)
  const [compose, setCompose] = useState({ to: '', subject: '', text: ''})
  const [sendAccountId, setSendAccountId] = useState<number | ''>('')

  async function refresh(accountId?: number): Promise<void> {
    const [a, m] = await Promise.all([window.api.listAccounts(), window.api.listMessages(accountId)])
    setAccounts(a)
    setMessages(m)
    if (a.length > 0 && sendAccountId === '') setSendAccountId(a[0].id)
  }

  useEffect(() => {
    ;(async () => {
      const saved = await window.api.getLayout()
      setLayout((saved as MosaicNode<PanelId>) || DEFAULT_LAYOUT)
      await refresh()
    })().catch((e) => setStatus(String(e)))
  }, [])

  function onLayoutChange(next: MosaicNode<PanelId> | null): void {
    setLayout(next)
    if (next) void window.api.saveLayout(next)
  }

  async function onAddAccount(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    setStatus('Connecting and saving account...')
    try {
      await window.api.addAccount(form)
      setForm(emptyForm)
      await refresh()
      setStatus('Account added. Click Sync to fetch mail.')
    } catch (err) {
      setStatus(`Error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function onSync(): Promise<void> {
    if (accounts.length === 0) {
      setStatus('Add an account first.')
      return
    }
    setBusy(true)
    setStatus('Syncing INBOX...')
    try {
      let total = 0
      for (const a of accounts) {
        const r = await window.api.syncAccount(a.id)
        total += r.added
      }
      await refresh()
      setStatus(`Sync done. ${total} new message(s).`)
    } catch (err) {
      setStatus(`Sync error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function onSend(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (sendAccountId === '') {
      setStatus('Add an account first.')
      return
    }
    setBusy(true)
    setStatus('Sending...')
    try {
      await window.api.sendMail({ accountId: Number(sendAccountId), ...compose })
      setCompose({ to: '', subject: '', text: '' })
      setStatus('Sent.')
    } catch (err) {
      setStatus(`Send error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function openMessage(id: number): Promise<void> {
    const m = await window.api.getMessage(id)
    setSelected(m)
    if (m && !m.seen) {
      setMessages((prev) => prev.map((x) => (x.id === id ? { ...x, seen: 1 } : x)))
      window.api.setMessageSeen(id, true).catch((err) => setStatus(`Error: ${String(err)}`))
    }
  }

  async function onToggleSeen(): Promise<void> {
    if (!selected) return
    const next = selected.seen ? false: true
    setBusy(true)
    try {
      await window.api.setMessageSeen(selected.id, next)
      setSelected({ ...selected, seen: next ? 1 : 0 })
      await refresh()
    } catch (err) {
      setStatus(`Error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function onArchive(): Promise<void> {
    if (!selected) return
    const id = selected.id
    setSelected(null)
    setMessages((prev) => prev.filter((m) => m.id !== id))
    setStatus('Archiving...')
    window.api.archiveMessage(id).then(() => {
      setStatus('Archived.')
    }).catch((err) => {
      setStatus(`Error: ${String(err)}`)
      void refresh()
    })
  }

  async function onDelete(): Promise<void> {
    if (!selected) return
    const id = selected.id
    setSelected(null)
    setMessages((prev) => prev.filter((m) => m.id !== id))
    setStatus('Deleting...')
    window.api.deleteMessage(id).then(() => {
      setStatus('Deleted,')
    }).catch((err) => {
      setStatus(`Error: ${String(err)}`)
      void refresh()
    })
  }

  function renderPanel(id: PanelId): React.JSX.Element {
    if (id === 'accounts') {
      return (
        <div className="panel">
          <div className="panel-actions">
            <button onClick={onSync} disabled={busy}>Sync</button>
            <button onClick={() => onLayoutChange(DEFAULT_LAYOUT)} disabled={busy}>Reset layout</button>
          </div>
          <div className="account-list">
            {accounts.length === 0 && <div className="muted">No accounts yet.</div>}
            {accounts.map((a) => (
              <div key={a.id} className="account-item">
                <div className="account-name">{a.name}</div>
                <div className="muted">{a.email}</div>
              </div>
            ))}
          </div>
          <form className="account-form" onSubmit={onAddAccount}>
            <h4>Add IMAP account</h4>
            <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            <input placeholder="IMAP host" value={form.imapHost} onChange={(e) => setForm({ ...form, imapHost: e.target.value })} required />
            <input placeholder="IMAP port" type="number" value={form.imapPort} onChange={(e) => setForm({ ...form, imapPort: Number(e.target.value) })} required />
            <input placeholder="SMTP host" value={form.smtpHost} onChange={(e) => setForm({ ...form, smtpHost: e.target.value })} required />
            <input placeholder="SMTP port" type="number" value={form.smtpPort} onChange={(e) => setForm({ ...form, smtpPort: Number(e.target.value) })} required />
            <input placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
            <input type="password" placeholder="Password / app password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value})} autoCapitalize="off" autoCorrect="off" spellCheck={false} required />
            <button type="submit" disabled={busy}>Add account</button>
          </form>
          <form className="account-form" onSubmit={onSend}>
            <h4>Send email</h4>
            <select value={sendAccountId} onChange={(e) => setSendAccountId(Number(e.target.value))}>
              <option value="" disabled>Select account</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.email}</option>
              ))}
            </select>
            <input placeholder="To" value={compose.to} onChange={(e) => setCompose({ ...compose, to: e.target.value })} required />
            <input placeholder="Subject" value={compose.subject} onChange={(e) => setCompose({ ...compose, subject: e.target.value })} required />
            <textarea placeholder="Message" value={compose.text} onChange={(e) => setCompose({ ...compose, text: e.target.value })} rows={6} required />
            <button type="submit" disabled={busy}>Send</button>
          </form>
          <div className="status">{status}</div>
        </div>
      )
    }
    if (id === 'inbox') {
      return (
        <div className='panel'>
          {messages.length === 0 && <div className="muted">No messages. Add an account and sync.</div>}
          {messages.map((m) => (
            <button key={m.id} className={`msg-row ${m.seen ? '' : 'unread'} ${selected?.id === m.id ? 'active' : ''}`} onClick={() => openMessage(m.id)}>
              <div className="msg-from">{m.from_name || m.from_address || '(unknown)'}</div>
              <div className="msg-subject">{m.subject || '(no subject)'}</div>
              <div className="msg-snippet">{m.snippet}</div>
            </button>
          ))}
        </div>
      )
  }
  return (
    <div className="panel">
      {!selected && <div className="muted">Select a message.</div>}
      {selected && (
        <div className="message-view">
          <div className="msg-subject big">{selected.subject}</div>
          <div className="muted">From: {selected.from_name} &lt;{selected.from_address}&gt;</div>
          <div className="muted">Date: {selected.date || ''}</div>
          <div className="panel-actions">
            <button onClick={onToggleSeen} disabled={busy}>{selected.seen ? 'Mark unread' : 'Mark read'}</button>
            <button onClick={onArchive} disabled={busy}>Archive</button>
            <button onClick={onDelete} disabled={busy}>Delete</button>
          </div>
          <hr />
          {selected.body_html ? (
            <iframe className="msg-body" sandbox="" title="message" srcDoc={selected.body_html} />
          ) : (
            <pre className="msg-body-text">{selected.body_text || ''}</pre>
          )}
        </div>
      )}
    </div>
    )
  }

  if (!layout) return <div className="panel">{status}</div>

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">Certain</div>
        <div className="muted">Local-first mail</div>
      </div>
      <div className="mosaic-wrap mosaic-blueprint-theme">
        <Mosaic<PanelId>
          value={layout}
          onChange={onLayoutChange}
          renderTile={(id, path) => (
            <MosaicWindow<PanelId> path={path} title={TITLE[id]}>
              {renderPanel(id)}
            </MosaicWindow>
          )}
        />
      </div>
    </div>
  )
}

export default App