import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { ChatMessage, GameAction, Team } from './api'

const clockTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const emptyChat: ChatMessage[] = []

export function RoomChat({ messages = emptyChat, teams, disabled, feedback, act, teacherName = 'Teacher', canRename = false }: {
  messages?: ChatMessage[]
  teams: Team[]
  disabled: boolean
  feedback: string
  act: GameAction
  teacherName?: string
  canRename?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(() => matchMedia('(min-width: 960px)').matches)
  const [editingName, setEditingName] = useState(false)
  const [name, setName] = useState(teacherName)
  const [seen, setSeen] = useState(messages.at(-1)?.id)
  const [draft, setDraft] = useState('')
  const [sendFailed, setSendFailed] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const toggle = useRef<HTMLButtonElement>(null)
  const latest = messages.at(-1)?.id
  const seenIndex = seen ? messages.findIndex(message => message.id === seen) : -1
  const unread = messages.length - seenIndex - 1
  const close = () => {
    setOpen(false)
    requestAnimationFrame(() => toggle.current?.focus())
  }

  useEffect(() => {
    if (!open) return
    setSeen(latest)
    const list = scroll.current
    if (list && atBottom.current) list.scrollTop = list.scrollHeight
  }, [latest, open])

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (disabled || !draft.trim()) return
    atBottom.current = true
    setSendFailed(false)
    if (await act('chat', { text: draft })) setDraft(current => current === draft ? '' : current)
    else setSendFailed(true)
  }

  return <aside className={'room-chat-dock' + (open ? ' open' : '')}>
    <button type="button" ref={toggle} aria-expanded={open} aria-controls={id} onClick={() => {
      atBottom.current = true
      setOpen(!open)
    }}>Room chat{!open && unread > 0 && <span className="chat-badge" aria-label={unread + ' unread'}>{unread}</span>}</button>
    <section id={id} className="room-chat-panel" hidden={!open} aria-labelledby={id + '-title'}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}>
      <div className="section-heading">
        <div><h2 id={id + '-title'}>Room chat</h2><p>Visible to every team and the teacher.</p></div>
        <button type="button" onClick={close}>Close</button>
      </div>
      {canRename && (editingName ? <form className="chat-compose" onSubmit={async event => {
        event.preventDefault()
        if (await act('renameTeacher', { name })) setEditingName(false)
      }}>
        <label className="sr-only" htmlFor={id + '-name'}>Teacher display name</label>
        <input id={id + '-name'} value={name} onChange={event => setName(event.target.value)} maxLength={40} required />
        <button disabled={disabled || !name.trim()}>Save name</button>
      </form> : <button type="button" className="chat-name" onClick={() => { setName(teacherName); setEditingName(true) }}>Change display name</button>)}
      <div className="chat-messages" ref={scroll} role="log" aria-label="Room messages" tabIndex={0} onScroll={event => {
        const list = event.currentTarget
        atBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 32
      }}>
        {messages.length === 0 && <p>No messages yet.</p>}
        {messages.map(({ id, team, text, at }) => <article className={team === null ? 'chat-message teacher-message' : 'chat-message'} key={id}>
          <div><strong>{team === null ? teacherName : teams[team]?.name ?? 'Team'}</strong>
            <time dateTime={new Date(at).toISOString()}>{clockTime.format(at)}</time></div>
          <p>{text}</p>
        </article>)}
      </div>
      <form className="chat-compose" onSubmit={event => void send(event)}>
        <label className="sr-only" htmlFor={id + '-message'}>Message to everyone</label>
        <input id={id + '-message'} placeholder="Message everyone" autoComplete="off" maxLength={280} value={draft}
          onChange={event => { setDraft(event.target.value); setSendFailed(false) }} />
        <button className="primary" disabled={disabled || !draft.trim()}>Send</button>
      </form>
      {sendFailed && <p role="status">{feedback || 'Message could not be sent. Try again.'}</p>}
    </section>
  </aside>
}
