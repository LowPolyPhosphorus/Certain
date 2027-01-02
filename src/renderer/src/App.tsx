import { useEffect, useState } from 'react'
import type { AccountRow, MessageRow, TagRow, AttachmentRow } from '../../preload/index.d'
import logoUrl from './assets/logo.svg'
import inboxIcon from './assets/icons/inbox-icon.png'
import inboxIconGreen from './assets/icons/inbox-icon-green.png'
import draftsIcon from './assets/icons/drafts-icon.png'
import draftsIconGreen from './assets/icons/drafts-icon-green.png'
import sentIcon from './assets/icons/sent-icon.png'
import sentIconGreen from './assets/icons/sent-icon-green.png'
import trashIcon from './assets/icons/trash-icon.png'
import trashIconGreen from './assets/icons/trash-icon-green.png'
import archiveIcon from './assets/icons/archive-icon.png'
import archiveIconGreen from './assets/icons/archive-icon-green.png'
import spamIcon from './assets/icons/spam-icon.png'
import spamIconGreen from './assets/icons/spam-icon-green.png'

type View = 'primary' | 'all'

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

const LABEL_COLORS = ['#2e7d46', '#3b82f6', "#eab300", '#f97316', '#ef4444', '#a855f7', '#ec4899', '#14b8a6', '#e5e7eb', '#111827']

function TagIcon(props: { color: string }): React.JSX.Element {
  return (
    <svg className="tag-icon" width="14" height="14" viewBox="0 0 24 24" style={{ color: props.color }} fill="currentColor">
      <path d ="M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58.55 0 1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41 0-.55-.23-1.06-.59-1.42zM6.5 8C5.67 8 5 7.33 5 6.5S5.67 5 6.5 5 8 5.67 8 6.5 7.33 8 6.5 8z" />
    </svg>
  )
}

function App(): React.JSX.Element {
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [messages, setMessages] = useState<MessageRow[]>([])
  const [selected, setSelected] = useState<MessageRow | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [status, setStatus] = useState('Ready')
  const [busy, setBusy] = useState(false)
  const [compose, setCompose] = useState({ to: '', subject: '', text: '' })
  const [sendAccountId, setSendAccountId] = useState<number | ''>('')
  const [view, setView] = useState<View>('all')
  const [activeAccountId, setActiveAccountId] = useState<number | 'all'>('all')
  const [showAccounts, setShowAccounts] = useState(false)
  const [showAddAccount, setShowAddAccount] = useState(false)
  const [showCompose, setShowCompose] = useState(false)
  const [folder, setFolder] = useState('INBOX')
  const [query, setQuery] = useState('')
  const [labels, setLabels] = useState<TagRow[]>([])
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [showNewLabel, setShowNewLabel] = useState(false)
  const [labelName, setLabelName] = useState('')
  const [labelColor, setLabelColor] = useState('#2e7d46')
  const [lastSync, setLastSync] = useState<Record<string, string>>({})
  const [showMore, setShowMore] = useState(false)
  const [attachments, setAttachments] = useState<AttachmentRow[]>([])
  const [editingDraftId, setEditingDraftId] = useState<number | null>(null)
  const [listWidth, setListWidth] = useState(360)
  const [showSettings, setShowSettings] = useState(false)
  const [appInfo, setAppInfo] = useState<{ version: string; userData: string; } | null>(null)
  const [editMode, setEditMode] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [sidebarOrder, setSidebarOrder] = useState<string[]>(['compose', 'inbox', 'drafts', 'sent', 'trash', 'archive', 'snoozed', 'spam', 'primary', 'allmail'])
  const [topbarOrder, setTopbarOrder] = useState<string[]>(['search', 'gear', 'profile'])

  async function loadLabels(id?: number): Promise<void> {
    setLabels(await window.api.listTags(id))
  }

  async function refresh(accountId?: number | 'all', folderPath: string = folder): Promise<void> {
    const id = accountId === undefined ? activeAccountId : accountId
    const [a, m] = await Promise.all([
      window.api.listAccounts(),
      window.api.listMessages(id === 'all' ? undefined : id, folderPath)
    ])
    setAccounts(a)
    setMessages(m)
    setActiveTag(null)
    void loadLabels()
    if (a.length > 0 && sendAccountId === '') setSendAccountId(a[0].id)
  }

  async function onSearch(q: string): Promise<void> {
    setQuery(q)
    if (q.trim().length < 2) {
      await refresh()
      return
    }
    const m = await window.api.searchMessages(q.trim(), activeAccountId === 'all' ? undefined : activeAccountId)
    setMessages(m)
  }

  function onDragStartItem(kind: string, id: string): void {
    setDragId(`${kind}:${id}`)
  }


  function onDropItem(kind: string, targetId: string): void {
    if (!dragId) return
    const [k, id] = dragId.split(':')
    if (k !== kind || id === targetId) return
    if (kind === 'side') {
      const next = sidebarOrder.filter((x) => x !== id)
      next.splice(next.indexOf(targetId), 0, id)
      setSidebarOrder(next)
      void window.api.saveLayout({ sidebarOrder: next, topbarOrder })
    } else {
      const next = topbarOrder.filter((x) => x !== id)
      next.splice(next.indexOf(targetId), 0, id)
      setTopbarOrder(next)
      void window.api.saveLayout({ sidebarOrder, topbarOrder: next })
    }
  }

  function renderSideItem(id: string): React.JSX.Element {
    const dragProps = {
      draggable: editMode,
      onDragStart: () => onDragStartItem('side', id),
      onDragOver: (e: React.DragEvent) => e.preventDefault(),
      onDrop: () => onDropItem('side', id)
    }
    switch (id) {
      case 'compose':
        return <button key={id} {...dragProps} className="compose-btn" onClick={() => setShowCompose(true)}><img className="nav-icon" src={draftsIconGreen} alt="" /><span>Compose</span><span className="compose-div" /><svg className="compose-chev" viewBox="0 0 24 24" fill="none" stroke="#B3FDAC" strokeWidth="2.5"><path d="m6 9 6 6 6-6" /></svg></button>
      case 'inbox':
        return <button key={id} {...dragProps} className={`nav-item ${folder === 'INBOX' ? 'active' : ''}`} onClick={() => { setFolder('INBOX'); void refresh(activeAccountId, 'INBOX') }}><img className="nav-icon" src={folder === 'INBOX' ? inboxIconGreen : inboxIcon} alt="" />Inbox</button>
      case 'drafts':
        return <button key={id} {...dragProps} className={`nav-item ${folder === 'Drafts' ? 'active' : ''}`} onClick={() => { setFolder('Drafts'); void refresh(activeAccountId, 'Drafts') }}><img className="nav-icon" src={folder === 'Drafts' ? draftsIconGreen : draftsIcon} alt="" />Drafts</button>
      case 'sent':
        return <button key={id} {...dragProps} className={`nav-item ${folder === 'Sent' ? 'active' : ''}`} onClick={() => { setFolder('Sent'); void refresh(activeAccountId, 'Sent') }}><img className="nav-icon" src={folder === 'Sent' ? sentIconGreen : sentIcon} alt="" />Sent</button>
      case 'trash':
        return <button key={id} {...dragProps} className={`nav-item ${folder === 'Trash' ? 'active' : ''}`} onClick={() => { setFolder('Trash'); void refresh(activeAccountId, 'Trash') }}><img className="nav-icon" src={folder === 'Trash' ? trashIconGreen : trashIcon} alt="" />Trash</button>
      case 'archive':
        return <button key={id} {...dragProps} className={`nav-item ${folder === 'Archive' ? 'active' : ''}`} onClick={() => { setFolder('Archive'); void refresh(activeAccountId, 'Archive') }}><img className="nav-icon" src={folder === 'Archive' ? archiveIconGreen : archiveIcon} alt="" />Archive</button>
      case 'snoozed':
        return <button key={id} {...dragProps} className={`nav-item ${folder === 'Snoozed' ? 'active' : ''}`} onClick={() => { setFolder('Snoozed'); void refresh(activeAccountId, 'Snoozed') }}>Snoozed</button>
      case 'spam':
        return <button key={id} {...dragProps} className={`nav-item ${folder === 'Spam' ? 'active' : ''}`} onClick={() => { setFolder('Spam'); void refresh(activeAccountId, 'Spam') }}><img className="nav-icon" src={folder === 'Spam' ? spamIconGreen : spamIcon} alt="" />Spam</button>
      case 'primary':
        return <button key={id} {...dragProps} className={`nav-item ${view === 'primary' ? 'active' : ''}`} onClick={() => setView('primary')}>Primary</button>
      case 'allmail':
        return <button key={id} {...dragProps} className={`nav-item ${view === 'all' ? 'active' : ''}`} onClick={() => setView('all')}>All Mail</button>
      default:
        return <div key={id} />
    }
  }

  useEffect(() => {
    void (async () => {
      try {
        const [a, m] = await Promise.all([window.api.listAccounts(), window.api.listMessages(), window.api.listTags()])
        setAccounts(a)
        setMessages(m)
        if (a.length > 0) setSendAccountId(a[0].id)
      } catch (e) {
        setStatus(String(e))
      }
    })()
    void window.api.appInfo().then(setAppInfo).catch(() => {})
    void window.api.getLayout().then((l) => { const layout = l as { sidebarOrder?: string[]; topbarOrder?: string[] } | null; if (Array.isArray(layout?.sidebarOrder)) setSidebarOrder(layout.sidebarOrder); if (Array.isArray(layout?.topbarOrder)) setTopbarOrder(layout.topbarOrder) }).catch(() => {})
  }, [])

  async function onAddAccount(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    setStatus('Connecting and saving account...')
    try {
      await window.api.addAccount(form)
      setForm(emptyForm)
      setShowAddAccount(false)
      await refresh()
      setStatus('Account added. Click Sync to fetch mail.')
    } catch (err) {
      setStatus(`Error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function onRemoveAccount(id: number): Promise<void> {
    setBusy(true)
    try {
      await window.api.removeAccount(id)
      if (activeAccountId === id) setActiveAccountId('all')
      setSendAccountId(accounts.filter((a) => a.id !== id)[0]?.id ?? '')
      setSelected(null)
      await refresh('all')
      setStatus('Account removed.')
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
        const s = await window.api.syncAccount(a.id, 'Sent')
        const p = await window.api.syncAccount(a.id, 'Spam')
        setLastSync((prev) => ({ ...prev, INBOX: new Date().toISOString(), Semt: new Date().toISOString(), Spam: new Date().toISOString(), Drafts: new Date().toISOString() }))
        const d = await window.api.syncAccount(a.id, 'Drafts') 
        total += r.added + s.added + p.added + d.added
      }
      await refresh()
      setStatus(`Sync done. ${total} new message(s).`)
    } catch (err) {
      setStatus(`Sync error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function onRefresh(): Promise<void> {
    if (accounts.length === 0) {
      setStatus('Add an account first.')
      return
    }
    setBusy(true)
    setStatus('Refreshing...')
    try {
      const now = new Date().toISOString()
      let total = 0
      for (const a of accounts) {
        for (const f of [undefined, 'Sent', 'Spam', 'Drafts'] as const) {
          const last = lastSync[f ?? 'INBOX'] || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
          const r = await window.api.refreshAccount(a.id, f, last)
          total += r.added
          if (r.syncedAt) setLastSync((prev) => ({ ...prev, [f ?? 'INBOX']: r.syncedAt! }))
        }
      }
      setStatus(`Refresh done. ${total} new message(s). Last: ${now.slice(11, 19)}`)
      await refresh()
    } catch (err) {
      setStatus(`Refresh error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  function onDragList(e: React.MouseEvent): void {
    e.preventDefault()
    const startX = e.clientX
    const startW = listWidth
    function onMove(ev: MouseEvent): void {
      setListWidth(Math.min(Math.max(startW + ev.clientX - startX, 240), Math.round(window.innerWidth * 0.7)))
    }
    function onUp(): void {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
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
      setShowCompose(false)
      if (editingDraftId) void window.api.deleteMessage(editingDraftId).then(() => { setEditingDraftId(null); void refresh() })
      setStatus('Sent.')
    } catch (err) {
      setStatus(`Send error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function onSaveDraft(): Promise<void> {
    if (sendAccountId === '') {
      setStatus('Add an account first.')
      return
    }
    setBusy(true)
    try {
      await window.api.saveDraft({ accountId: Number(sendAccountId), ...compose })
      if (editingDraftId) await window.api.deleteMessage(editingDraftId)
      setCompose({ to: '', subject: '', text: '' })
      setShowCompose(false)
      setEditingDraftId(null)
      setStatus('Draft saved.')
      await refresh()
    } catch (err) {
      setStatus(`Draft error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function openMessage(id: number): Promise<void> {
    const m = await window.api.getMessage(id)
    if (m && folder === 'Drafts') {
      setEditingDraftId(m.id)
      setSendAccountId(m.account_id)
      setCompose({ to: m.to_address || '', subject: m.subject || '', text: m.body_text || '' })
      setShowCompose(true)
      return
    }
    setSelected(m)
    setShowMore(false)
    setAttachments(await window.api.listAttachments(m?.id ?? -1))
    void loadLabels(m?.id)
    if (m && !m.seen) {
      setMessages((prev) => prev.map((x) => (x.id === id ? { ...x, seen: 1 } : x)))
      window.api.setMessageSeen(id, true).catch((err) => setStatus(`Error: ${String(err)}`))
    }
  }

  async function onDownload(att: AttachmentRow): Promise<void> {
    setBusy(true)
    try {
      const r = await window.api.downloadAttachment(att.id)
      setStatus(`Saved to ${r.path}`)
    } catch (err) {
      setStatus(`Error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function onToggleSeen(): Promise<void> {
    if (!selected) return
    const next = !selected.seen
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

  async function onSnooze(when: string): Promise<void> {
    if (!selected) return
    const until = new Date()
    if (when === 'today') until.setHours(20, 0, 0, 0)
    else if (when === 'tomorrow') { until.setDate(until.getDate() + 1); until.setHours(8, 0, 0, 0) }
    else { until.setDate(until.getDate() + 7); until.setHours(8, 0, 0, 0) }
    const id = selected.id
    setSelected(null)
    setMessages((prev) => prev.filter((m) => m.id !== id))
    const untilText = until.toISOString().slice(0, 19).replace('T', ' ')
    window.api.snoozeMessage(id, untilText).then(() => setStatus('Snoozed.')).catch((err) => { setStatus(`Error: ${String(err)}`); void refresh() })
  }

  async function onDelete(): Promise<void> {
    if (!selected) return
    const id = selected.id
    setSelected(null)
    setMessages((prev) => prev.filter((m) => m.id !== id))
    setStatus('Deleting...')
    window.api.deleteMessage(id).then(() => {
      setStatus('Deleted.')
    }).catch((err) => {
      setStatus(`Error: ${String(err)}`)
      void refresh()
    })
  }

  function onReply(): void {
    if (!selected) return
    const subject = selected.subject || ''
    setSendAccountId(selected.account_id)
    setCompose({
      to: selected.from_address || '',
      subject: subject.toLowerCase().startsWith('re:') ? subject : `Re: ${subject}`,
      text: `\n\n--- Original message ---\n${selected.body_text || ''}`
    })
    setShowCompose(true)
  }

  function onForward(): void {
    if (!selected) return
    const subject = selected.subject || ''
    setSendAccountId(selected.account_id)
    setCompose({
      to: '',
      subject: subject.toLowerCase().startsWith('fwd:') ? subject : `Fwd: ${subject}`,
      text: `\n\n--- Forwarded message ---\n${selected.body_text || ''}`
    })
    setShowCompose(true)
  }

  async function onShowTag(name: string): Promise<void> {
    setActiveTag(name)
    setSelected(null)
    setMessages(await window.api.listByTag(name, activeAccountId === 'all' ? undefined : activeAccountId))
  }

  async function onCreateLabel(): Promise<void> {
    const name = labelName.trim()
    if (!name) return
    await window.api.addTag(name, /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(labelColor.trim()) ? labelColor.trim() : '#2e7d46')
    setLabelName('')
    setLabelColor('#2e7d46')
    setShowNewLabel(false)
    await loadLabels(selected?.id)
  }

  async function onAssignTag(name: string): Promise<void> {
    if (!selected) return
    await window.api.addTag(name, '#2e7d46', selected.id)
    await loadLabels(selected.id)
  }

  async function onRemoveTag(name: string): Promise<void> {
    if (!selected) return
    await window.api.removeTag(selected.id, name)
    await loadLabels(selected.id)
  }

  const shownMessages = folder === 'INBOX' && view == 'primary' ? messages.slice(0, 25) : messages
  const activeLabel =
    activeAccountId === 'all'
      ? 'All accounts'
      : accounts.find((a) => a.id === activeAccountId)?.email || 'Account'
      const messageTags = labels.filter((t) => t.applied)

  return (
    <div className="app">
      <div className="topbar">
        <img className="brand-logo" src={logoUrl} alt="Certain logo" />
        <input className="search top-drag" style={{ order: topbarOrder.indexOf('search') }} draggable={editMode} onDragStart={() => onDragStartItem('top', 'search')} onDragOver={(e) => e.preventDefault()} onDrop={() => onDropItem('top', 'search')} placeholder="Search..." value={query} onChange={(e) => void onSearch(e.target.value)} />
        <button className="gear-btn top-drag" style={{ order: topbarOrder.indexOf('gear') }} draggable={editMode} onDragStart={() => onDragStartItem('top', 'gear')} onDragOver={(e) => e.preventDefault()} onDrop={() => onDropItem('top', 'gear')} onClick={() => setShowSettings(true)} title="Settings">⚙</button>
        <div className="profile-wrap top-drag" style={{ order: topbarOrder.indexOf('profile') }} draggable={editMode} onDragStart={() => onDragStartItem('top', 'profile')} onDragOver={(e) => e.preventDefault()} onDrop={() => onDropItem('top', 'profile')}>
          <button className="profile-btn" onClick={() => setShowAccounts((v) => !v)} title={activeLabel}>
            {activeLabel.slice(0, 1).toUpperCase()}
          </button>
          {showAccounts && (
            <div className="dropdown">
              <div className="dropdown-title">Accounts</div>
              <button className={`dropdown-item ${activeAccountId === 'all' ? 'active' : ''}`} onClick={() => { setActiveAccountId('all'); setShowAccounts(false); void refresh('all') }}>All accounts</button>
              {accounts.map((a) => (
                <button key={a.id} className={`dropdown-item ${activeAccountId === a.id ? 'active' : ''}`} onClick={() => { setActiveAccountId(a.id); setShowAccounts(false); void refresh(a.id) }}>
                  {a.email}
                </button>
              ))}
              <hr />
              <button className="dropdown-item" onClick={() => { setShowAddAccount(true); setShowAccounts(false) }}>Add account</button>
            </div>
          )}
        </div>
      </div>

      <div className="workspace" style={{ gridTemplateColumns: `40px 180px ${listWidth}px 6px 1fr` }}>
        <div className="rail"><button className={editMode ? 'rail-btn-active' : 'rail-btn'} onClick={() => setEditMode((v) => !v)} title="Edit layout">✎</button></div>
        <aside className="sidebar">
          {sidebarOrder.map((id) => renderSideItem(id))}
          <div className="nav-label-head">Labels</div>
          {labels.map((t) => (
            <button key={t.id} className={`nav-item tag-item ${activeTag === t.name ? 'active' : ''}`} onClick={() => void onShowTag(t.name)}><TagIcon color={t.color || '#2e7d46'} />{t.name}</button>
          ))}
          <button className="nav-item tag-item" onClick={() => setShowNewLabel((v) => !v)}>+ New label</button>
          {showNewLabel && (
            <div className="new-label-form">
              <input placeholder="Name" value={labelName} onChange={(e) => setLabelName(e.target.value)} />
              <div className="tag-colors">
                {LABEL_COLORS.map((c) => (
                  <button key={c} type="button" className={`tag-swatch ${labelColor.toLocaleLowerCase() === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setLabelColor(c)} />
                ))}
              </div>
              <input placeholder="#2e7d46" value={labelColor} onChange={(e) => setLabelColor(e.target.value)} />
              <button className="nav-item" onClick={onCreateLabel}>Create Label</button>
            </div>
          )}
          <div className="nav-spacer" />
          <button className="nav-item" onClick={() => setShowAccounts((v) => !v)}>Accounts</button>
          <div className="sidebar-status">{status}</div>
        </aside>

        <section className="list-pane">
          <div className="pane-head">
            <div>{folder !== 'INBOX' ? folder: view === 'primary' ? 'Primary' : 'All Mail'}</div>
            <span className="pane-actions"><button onClick={onRefresh} disabled={busy}>Refresh</button><button onClick={onSync} disabled={busy}>Sync</button></span>
          </div>
          {shownMessages.length === 0 && <div className="muted pad">No messages. Add an account and sync.</div>}
          {shownMessages.map((m) => (
            <button key={m.id} className={`msg-row ${m.seen ? '' : 'unread'} ${selected?.id === m.id ? 'active' : ''}`} onClick={() => openMessage(m.id)}>
              <div className="msg-avatar">{(m.from_name || m.from_address || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</div>
              <div className="msg-main">
              <div className="msg-from">{m.from_name || m.from_address || '(unknown)'}</div>
              <div className="msg-subject">{m.subject || '(no subject)'}</div>
              <div className="msg-snippet">{m.snippet}</div>
              </div>
              <div className="msg-date">{m.date ? new Date(m.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''}</div>
            </button>
          ))}
        </section>
        
        <div className="list-divider" onMouseDown={onDragList} />

        <section className="message-pane">
          {!selected && <div className="muted pad">Select a message.</div>}
          {selected && (
            <div className="message-view">
              <div className="msg-toolbar">
                <button onClick={onArchive} disabled={busy}>Archive</button>
                <button onClick={onDelete} disabled={busy}>Delete</button>
                <select value="" onChange={(e) => { if (e.target.value) void onSnooze(e.target.value) }}>
                  <option value="" disabled>Snooze</option>
                  <option value="today">Later today</option>
                  <option value="tomorrow">Tomorrow</option>
                  <option value="week">Next week</option>
                </select>
                <select value="" onChange={(e) => { if (e.target.value) void onAssignTag(e.target.value) }}>
                  <option value="" disabled>Label</option>
                  {labels.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
                </select>
                <div className="more-wrap">
                  <button onClick={() => setShowMore((v) => !v)}>More</button>
                  {showMore && (
                    <div className="dropdown more-menu">
                      <button className="dropdown-item" disabled={busy} onClick={() => { setShowMore(false); void onToggleSeen() }}>{selected.seen ? 'Mark unread' : 'Mark read'}</button>
                    </div>
                  )}
                </div>
              </div>
              <div className="msg-head">
                <div className="msg-avatar big">{(selected.from_name || selected.from_address || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</div>
                <div className="msg-head-main">
              <div className="msg-subject big">{selected.subject} <span className="msg-date-inline">{selected.date ? new Date(selected.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''}</span></div>
              <div className="muted">From: {selected.from_name} &lt;{selected.from_address}&gt;</div>
              {messageTags.length > 0 && (
                <div className="tag-chips">{messageTags.map((t) => <button key={t.id} type="button" className="tag-chip" style={{ borderColor: t.color || '#2e7d46' }} onClick={() => void onRemoveTag(t.name)}>{t.name} x</button>)}</div>
              )}
              </div>
              <div className="msg-head-actions">
                <button onClick={onReply}>Reply</button>
                <button onClick={onForward}>Fwd</button>
              </div>
            </div>
              <hr />
              {selected.body_html ? (
                <iframe className="msg-body" sandbox="" title="message" srcDoc={selected.body_html} />
              ) : (
                <pre className="msg-body-text">{selected.body_text || ''}</pre>
              )}
              {attachments.length > 0 && (
                <div className="att-list">
                  {attachments.map((a) => (
                    <button key={a.id} className="att-row" disabled={busy} onClick={() => void onDownload(a)}>{a.filename || 'attachment'} ({a.size ? Math.round(a.size / 1024) + ' KB' : ''})</button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {showAddAccount && (
        <div className="modal-backdrop" onClick={() => setShowAddAccount(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Add account</h3>
              <button onClick={() => setShowAddAccount(false)}>Close</button>
            </div>
            <form className="account-form" onSubmit={onAddAccount}>
              <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              <input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              <input placeholder="IMAP host" value={form.imapHost} onChange={(e) => setForm({ ...form, imapHost: e.target.value })} required />
              <input placeholder="IMAP port" type="number" value={form.imapPort} onChange={(e) => setForm({ ...form, imapPort: Number(e.target.value) })} required />
              <input placeholder="SMTP host" value={form.smtpHost} onChange={(e) => setForm({ ...form, smtpHost: e.target.value })} required />
              <input placeholder="SMTP port" type="number" value={form.smtpPort} onChange={(e) => setForm({ ...form, smtpPort: Number(e.target.value) })} required />
              <input placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
              <input type="password" placeholder="Password / app password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoCapitalize="off" autoCorrect="off" spellCheck={false} required />
              <button type="submit" disabled={busy}>Add account</button>
            </form>
          </div>
        </div>
      )}

      {showCompose && (
        <div className="compose-popup">
          <div className="compose-head">
            <span>New message</span>
            <button type="button" onClick={() => { setShowCompose(false); setEditingDraftId(null) }}>X</button>
          </div>
          <form className="compose-form" onSubmit={onSend}>
            <select value={sendAccountId} onChange={(e) => setSendAccountId(Number(e.target.value))}>
              <option value="" disabled>From</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.email}</option>)}
            </select>
            <input placeholder="To" value={compose.to} onChange={(e) => setCompose({ ...compose, to: e.target.value })} required />
            <input placeholder="Subject" value={compose.subject} onChange={(e) => setCompose({ ...compose, subject: e.target.value })} required />
            <textarea placeholder="Message" value={compose.text} onChange={(e) => setCompose({ ...compose, text: e.target.value })} required />
            <button type="button" disabled={busy} onClick={onSaveDraft}>Save draft</button>
            <button type="submit" disabled={busy}>Send</button>
          </form>
        </div>
      )}
      {showSettings && (
        <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Settings</h3>
              <button onClick={() => setShowSettings(false)}>Close</button>
            </div>
            <div className="muted">Version {appInfo?.version || ''}</div>
            <div className="muted">Data folder: {appInfo?.userData || ''}</div>
            <hr />
            {accounts.length === 0 && <div className="muted">No accounts yet.</div>}
            {accounts.map((a) => (
              <div key={a.id} className="settings-account">
                <div>
                  <div className="settings-name">{a.name}</div>
                  <div className="muted">{a.email}</div>
                  <div className="muted">{a.imap_host}:{a.imap_port}</div>
                </div>
                <button disabled={busy} onClick={() => void onRemoveAccount(a.id)}>Remove</button>
              </div>
            ))}
          </div>
        </div>
      )}
      </div>
  )
}

export default App
