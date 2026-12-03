import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, boardLink, errorText, gameTitle, money, phaseLabel, request, slotLabel, type Board, type Game, type Mode, type Slot, type Snapshot, type State, type Summary } from './api'
import { TeamRosters } from './roster'
import { MusicButton } from './music'
import { RoomChat } from './room-chat'
import { RoundEffects } from './round-effects'
import { Clock, EvidenceCard, Feedback, Header, Results, Scoreboard } from './components'
import { useSession } from './session'

const tokenKey = 'balance:teacher'
const notices = ['Rotate roles now.', 'Check the dates and references.', 'Compare the cash book and bank statement.', 'Discuss your evidence before submitting.', 'Listen to your teacher.']

export function Teacher({ invite, preferredGame }: { invite: string; preferredGame: Game }) {
  const [token, setToken] = useState(() => sessionStorage.getItem(tokenKey) ?? '')
  const [pin, setPin] = useState('')
  const [needsPin, setNeedsPin] = useState<boolean>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [room, setRoom] = useState<{ id: string; initial?: Snapshot } | null>(null)
  const [rooms, setRooms] = useState<Summary[]>([])

  const handleAccessLost = useCallback((error: ApiError) => {
    setNotice(error.message)
    setRoom(null)
    if (error.status === 401) {
      sessionStorage.removeItem(tokenKey)
      setToken('')
    }
  }, [])

  useEffect(() => {
    if (token && !room) {
      let current = true
      void request<{ rooms: Summary[] }>({ type: 'hostRooms', token })
        .then(result => { if (current) setRooms(result.rooms) })
        .catch(error => { if (current) error instanceof ApiError ? handleAccessLost(error) : setNotice(errorText(error)) })
      return () => { current = false }
    }
    if (!token && /^[a-f0-9]{64}$/.test(invite)) {
      let current = true
      void request<{ needsPin: boolean }>({ type: 'hostStatus', invite })
        .then(result => { if (current) setNeedsPin(result.needsPin) })
        .catch(error => { if (current) setNotice(errorText(error)) })
      return () => { current = false }
    }
  }, [token, room, invite, handleAccessLost])

  async function unlock(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try {
      const result = await request<{ token: string }>({ type: 'unlock', invite, pin })
      sessionStorage.setItem(tokenKey, result.token)
      setToken(result.token)
      setPin('')
    } catch (error) {
      setNotice(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setNotice('')
    try {
      const result = await request<Snapshot & { roomId: string }>({
        type: 'create', token, options: {
          mode: fields.get('mode') as Mode,
          game: fields.get('game'),
          duration: Number(fields.get('duration')),
          pin: fields.get('roomPin') || null,
          decoys: fields.get('decoys') === 'on',
        },
      })
      setRoom({ id: result.roomId, initial: result })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) handleAccessLost(error)
      else setNotice(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  async function lock() {
    setBusy(true)
    try {
      await request({ type: 'lock', token })
      sessionStorage.removeItem(tokenKey)
      setToken('')
      setRoom(null)
      setNotice('')
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) handleAccessLost(error)
      else setNotice(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  if (!token) return <><Header label="Teacher access" /><main className="narrow">
    <section className="entry panel">
      <p className="eyebrow">Private teacher console</p>
      <h1>{needsPin ? 'Set your teacher PIN' : 'Unlock the console'}</h1>
      {invite ? <form onSubmit={event => void unlock(event)}>
        <label>Four-digit teacher PIN<input autoFocus inputMode="numeric" type="password" pattern="[0-9]{4}" maxLength={4} value={pin} onChange={event => setPin(event.target.value)} required /></label>
        <button className="primary" disabled={busy}>{needsPin ? 'Set PIN and enter' : 'Unlock'}</button>
      </form> : <p>Open your private teacher link to continue.</p>}
      <Feedback text={notice} />
    </section></main></>

  if (room) return <TeacherRoom key={room.id} room={room} token={token} onAccessLost={handleAccessLost} onRooms={() => { setNotice(''); setRoom(null) }} />
  return <><Header label="Teacher console"><button disabled={busy} onClick={() => void lock()}>Lock console</button></Header>
    <main>
      <div className="case-heading"><div><p className="eyebrow">Teacher console</p><h1>Run a match</h1></div></div>
      <div className="teacher-layout">
        <section className="panel"><h2>Create a room</h2>
          <form onSubmit={event => void create(event)}>
            <label>Game<select name="game" aria-label="Game" defaultValue={preferredGame}><option value="accounting">{gameTitle.accounting}</option><option value="it">{gameTitle.it}</option></select></label>
            <label>Match format<select name="mode" defaultValue="campuses"><option value="campuses">Three campuses · six boards</option><option value="duel">Two rival teams · two boards</option></select></label>
            <label>Play time in minutes<input name="duration" type="number" min={5} max={45} defaultValue={17} required /></label>
            <label>Room PIN <small>Optional</small><input name="roomPin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" /></label>
            <label className="choice"><input type="checkbox" name="decoys" defaultChecked />Allow one decoy per team</label>
            <button className="primary" disabled={busy}>Create room</button>
          </form><Feedback text={notice} />
        </section>
        <section className="panel"><h2>Recent rooms</h2>
          {rooms.length ? <div className="record-list">{rooms.map(item => <button className="room-button" key={item.id} onClick={() => setRoom({ id: item.id })}>
            <strong>{gameTitle[item.game ?? 'accounting']}</strong><span>{item.mode === 'campuses' ? 'Three campuses' : 'Two rival teams'} · {phaseLabel[item.phase]} · Round {item.round} · {item.id.slice(-6).toUpperCase()}</span>
          </button>)}</div> : <p>No rooms yet.</p>}
        </section>
      </div>
    </main></>
}

function TeacherRoom({ room, token, onAccessLost, onRooms }: {
  room: { id: string; initial?: Snapshot }; token: string; onAccessLost: (error: ApiError) => void; onRooms: () => void
}) {
  const { state, online, offset, message, busy, act } = useSession({ roomId: room.id, token, initial: room.initial, host: true, onAccessLost })
  const [copied, setCopied] = useState('')
  const [announcement, setAnnouncement] = useState(notices[0])
  const [destination, setDestination] = useState('')
  const link = boardLink(room.id)
  const disabled = busy || !online
  const boards = state?.boards ?? []
  const slots: Slot[] = state?.mode === 'duel' ? ['combined'] : ['evidence', 'accounts']
  const waiting = boards.filter(board => board.team === null)
  const ready = boards.filter(board => board.team !== null).length
  const needed = (state?.teams.length ?? 0) * slots.length
  const target = destination === '' ? null : Number(destination)
  const visibleClues = state?.inbox.filter(clue => !clue.hidden) ?? []
  const prompts = state?.game === 'it' ? notices.map((text, i) => i === 2 ? 'Compare the support ticket and the retest report.' : text) : notices

  return <><Header label="Teacher console" game={state?.game ?? 'accounting'} online={online}><button onClick={onRooms}>All rooms</button>
    {state && <Clock state={state} offset={offset} />}
    {state && <RoundEffects state={state} offset={offset} />}
    <MusicButton />
  </Header><div className="room-layout"><main>
    {!state ? <p role="status">Loading room…</p> : <>
      <div className="case-heading"><div><p className="eyebrow">Round {state.round}</p><h1>{state.mode === 'duel' ? 'Two rival teams' : 'Three-campus match'}</h1></div></div>
      <Scoreboard state={state} />
      <section className="panel teacher-share">
        <div><h2>Shared board link</h2><p>Open this link on every IWB. Ask staff for each board’s code, then assign it below.</p></div>
        <label className="sr-only" htmlFor="board-link">Shared board link</label>
        <div className="link-row"><input id="board-link" readOnly value={link} onFocus={event => event.currentTarget.select()} /><button className="primary" onClick={async () => {
          try { await navigator.clipboard.writeText(link); setCopied('Board link copied.') }
          catch { setCopied('Select the link and copy it manually.') }
        }}>Copy link</button></div>
        <Feedback text={copied} />
      </section>

      <div className="teacher-layout">
        <section className="panel"><div className="section-heading"><h2>Board assignments</h2><span className="verified">{ready} / {needed} assigned</span></div>
          <div className="teams">{state.teams.map((team, index) => <div key={index} className="team-card">
            <h3>{team.name}</h3>
            {slots.map(slot => {
              const board = boards.find(item => item.team === index && item.slot === slot)
              return <Assignment key={slot} slot={slot} title={state.game === 'it' && slot === 'accounts' ? 'Recovery desk' : slotLabel[slot]} team={index} waiting={waiting} board={board} disabled={disabled}
                assign={(boardId, team, slot) => void act('assign', { boardId, team, slot })}
                remove={boardId => { if (window.confirm('Remove this board from the room?')) void act('remove', { boardId }) }} />
            })}
          </div>)}</div>
          <details open={waiting.length > 0}><summary>Waiting boards ({waiting.length})</summary>
            {waiting.length === 0 && <p>No boards waiting.</p>}
            {waiting.map(board => <div className="waiting-row" key={board.id}><code>{board.label}</code><span>{boardOnline(board) ? 'Connected' : 'Last seen over 30s ago'}</span>
              <button className="quiet" disabled={disabled} onClick={() => { if (window.confirm('Remove this waiting board?')) void act('remove', { boardId: board.id }) }}>Remove</button></div>)}
          </details>
        </section>

        <section className="panel moderation"><h2>Round controls</h2>
          <div className="button-row">
            {state.phase === 'lobby' && <button className="primary" disabled={disabled || ready !== needed} onClick={() => void act('start')}>Start round</button>}
            {state.phase === 'playing' && <button className="primary" disabled={disabled} onClick={() => void act('pause')}>Pause</button>}
            {state.phase === 'paused' && <button className="primary" disabled={disabled} onClick={() => void act('resume')}>Resume</button>}
            {['playing', 'paused'].includes(state.phase) && <button disabled={disabled} onClick={() => void act('extend', { minutes: 1 })}>Add 1 minute</button>}
            <button disabled={disabled} onClick={() => void act('seal', { value: !state.sealed })}>{state.sealed ? 'Open lobby' : 'Lock lobby'}</button>
          </div>
          <label>Send to<select value={destination} onChange={event => setDestination(event.target.value)}>
            <option value="">All teams</option>{state.teams.map((team, i) => <option key={team.name} value={i}>{team.name}</option>)}
          </select></label>
          <label>Teacher prompt<select value={announcement} onChange={event => setAnnouncement(event.target.value)}>
            {prompts.map(text => <option value={text} key={text}>{text}</option>)}
          </select></label>
          <div className="button-row">
            <button disabled={disabled || !['playing', 'paused', 'tiebreak'].includes(state.phase)} onClick={() => void act('notice', { team: target, text: announcement })}>Send prompt</button>
            <button disabled={disabled || !['playing', 'paused'].includes(state.phase)} onClick={() => void act('release', { team: target })}>Release required clues</button>
          </div>
          <div className="button-row secondary-controls">
            {['playing', 'paused', 'tiebreak'].includes(state.phase) && <button className="danger" disabled={disabled} onClick={() => {
              if (window.confirm('End the round and declare a result?')) void act('end')
            }}>End round</button>}
            {state.phase === 'finished' && <button disabled={disabled || state.solutionSets.length > 0} onClick={() => void act('reveal')}>Reveal solution</button>}
            {state.phase !== 'lobby' && <button disabled={disabled} onClick={() => {
              if (window.confirm('Start a fresh round? Current progress and clues will reset.')) void act('restart')
            }}>Prepare next round</button>}
          </div>
        </section>
      </div>
      {state.phase === 'finished' && <Results state={state} />}
      <TeamRosters teams={state.teams} game={state.game} act={act} disabled={disabled} />
      <section className="panel"><h2>Clue exchange activity</h2>
        {!visibleClues.length && <p>No records exchanged yet.</p>}
        <div className="card-grid">{visibleClues.map(clue => <EvidenceCard key={clue.to + '/' + clue.card.id} card={clue.card} showAmount={state.game !== 'it'}>
          <p>{state.teams[clue.from]?.name} → {state.teams[clue.to]?.name} · {clue.decoy ? 'Decoy' : clue.release === 'automatic' ? 'Auto-released' : clue.release === 'teacher' ? 'Teacher release' : 'Genuine'}</p>
          {clue.decoy && <button disabled={disabled} onClick={() => void act('hide', { team: clue.to, cardId: clue.card.id })}>Hide decoy</button>}
        </EvidenceCard>)}</div>
      </section>
      <div className={message ? 'sticky-feedback' : ''}><Feedback text={message} /></div>
    </>}
  </main>{state && <RoomChat messages={state.chat} teams={state.teams} teacherName={state.teacherName} canRename disabled={disabled} feedback={message} act={act} />}</div></>
}

function boardOnline(board: Board) {
  return board.lastSeen !== null && Date.now() - Date.parse(board.lastSeen) < 30000
}

function Assignment({ team, slot, title, waiting, board, disabled, assign, remove }: {
  team: number; slot: Slot; title: string; waiting: Board[]; board?: Board; disabled: boolean
  assign: (id: string, team: number, slot: Slot) => void; remove: (id: string) => void
}) {
  const [choice, setChoice] = useState('')
  const usable = waiting.some(item => item.id === choice)
  return <div className="assignment">
    <div className="assignment-header"><strong>{title}</strong>{board ? <span><code>{board.label}</code> · {boardOnline(board) ? 'Connected' : 'Offline'}</span> : <span>Unassigned</span>}</div>
    <div className="button-row">
      <select aria-label={'Board code for ' + title} value={usable ? choice : ''} disabled={disabled || !waiting.length} onChange={event => setChoice(event.target.value)}>
        <option value="">Select board code</option>{waiting.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
      </select>
      <button disabled={disabled || !usable} onClick={() => {
        if (!board || window.confirm('Replace the board in this position?')) {
          assign(choice, team, slot)
          setChoice('')
        }
      }}>{board ? 'Replace' : 'Assign'}</button>
      {board && <button className="quiet" disabled={disabled} onClick={() => remove(board.id)}>Remove</button>}
    </div>
  </div>
}
