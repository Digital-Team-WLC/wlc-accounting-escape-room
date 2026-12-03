import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent, type PointerEvent } from 'react'
import { ApiError, errorText, money, parsePounds, request, roleLabel, slotLabel, type CaseFile, type GameAction, type Slot, type Snapshot, type State } from './api'
import { Clock, EvidenceCard, Feedback, Header, Results, Scoreboard } from './components'
import { MusicButton } from './music'
import { RoomChat } from './room-chat'
import { RoundEffects, gameFeedback } from './round-effects'
import { useSession } from './session'

const storageKey = (roomId: string) => 'balance:board:' + roomId
const challengeReasons = [['date', 'Wrong statement period'], ['reference', 'Reference does not match'], ['status', 'Draft or unverified record']]
const verdictReasons = [
  ['duplicate-and-timing', 'A duplicate payment and missing bank charge needed cash-book corrections. The deposit was in transit.'],
  ['all-bank', 'All three differences were errors on the bank statement.'],
  ['write-off', 'The deposit was missing from the cash book and should be written off.'],
]

export function BoardLobby({ roomId }: { roomId: string }) {
  const [token, setToken] = useState(() => sessionStorage.getItem(storageKey(roomId)) ?? '')
  const [initial, setInitial] = useState<Snapshot>()
  const [askPin, setAskPin] = useState(false)
  const [pin, setPin] = useState('')
  const [joining, setJoining] = useState(false)
  const [notice, setNotice] = useState('')
  const autoJoin = useRef(false)

  const join = useCallback(async (roomPin?: string) => {
    setNotice('')
    setJoining(true)
    try {
      const result = await request<Snapshot & { token: string }>({ type: 'join', roomId, pin: roomPin })
      sessionStorage.setItem(storageKey(roomId), result.token)
      setInitial(result)
      setToken(result.token)
    } catch (error) {
      if (error instanceof ApiError && error.status === 428) setAskPin(true)
      else setNotice(errorText(error))
    } finally {
      setJoining(false)
    }
  }, [roomId])

  const onAccessLost = useCallback((error: ApiError) => {
    sessionStorage.removeItem(storageKey(roomId))
    setInitial(undefined)
    setToken('')
    setNotice(error.message)
    setAskPin(false)
  }, [roomId])

  useEffect(() => {
    if (!token && !autoJoin.current) {
      autoJoin.current = true
      void join()
    }
  }, [token, join])

  if (token) return <PlayerRoom roomId={roomId} token={token} initial={initial} onAccessLost={onAccessLost} />
  return <><Header label="Board lobby" /><main className="narrow">
    <section className="panel entry">
      <p className="eyebrow">Board lobby</p><h1>Connect this board</h1>
      {joining ? <p role="status">Connecting to the room…</p> : askPin ?
        <form onSubmit={event => { event.preventDefault(); void join(pin) }}>
          <label>Room PIN<input autoFocus type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={pin} onChange={event => setPin(event.target.value)} required /></label>
          <button className="primary">Join room</button>
        </form> : <button className="primary" onClick={() => void join()}>Join room</button>}
      <Feedback text={notice} />
    </section>
  </main></>
}

function PlayerRoom({ roomId, token, initial, onAccessLost }: { roomId: string; token: string; initial?: Snapshot; onAccessLost: (error: ApiError) => void }) {
  const { state, online, offset, message, busy, act } = useSession({ roomId, token, initial, host: false, onAccessLost })
  const desk = state?.board?.slot
  return <><Header game={state?.game ?? 'accounting'} label={desk === 'accounts' && state?.game === 'it' ? 'Recovery desk' : desk ? slotLabel[desk] : 'Board lobby'} online={online}>
    {state && <Clock state={state} offset={offset} />}
    {state && state.teamIndex !== null && <RoundEffects state={state} offset={offset} />}
    <MusicButton />
    {document.fullscreenEnabled && <FullScreenButton />}
  </Header><div className="room-layout"><main>
    {state ? <>
      <Scoreboard state={state} />
      {!state.caseFile || !state.progress || state.phase === 'lobby' ? <section className="panel wait">
        <p className="eyebrow">{state.teamIndex === null ? 'Waiting for assignment' : 'Board ready'}</p>
        <h1>{state.teamIndex === null ? 'Tell your teacher this code' : state.teams[state.teamIndex]?.name}</h1>
        <strong className="board-code">{state.board?.label}</strong>
        <p>{state.teamIndex === null ? 'Your teacher will assign this screen to a team.' : 'Your teacher will start the round when all boards are ready.'}</p>
      </section> : state.phase === 'finished' ? <Results state={state} /> : <>
        {state.phase === 'paused' && <p className="banner" role="status">The teacher paused the round. You can still inspect the records.</p>}
        {state.messages.at(-1) && <p className="banner" role="status">{state.teacherName ?? 'Teacher'} · {state.messages.at(-1)?.text}</p>}
        <RoundPlay
          key={String(state.round) + '/' + state.teamIndex + '/' + state.board?.slot}
          roomId={roomId} state={state} file={state.caseFile} progress={state.progress} act={act}
          disabled={!online || busy || state.phase === 'paused'} />
      </>}
      <div className={message ? 'sticky-feedback game-feedback' : ''} key={message}><Feedback text={gameFeedback(message)} /></div>
    </> : <p role="status">Connecting to your board…</p>}
  </main>{state && state.teamIndex !== null && <RoomChat messages={state.chat} teams={state.teams} teacherName={state.teacherName} disabled={!online || busy} feedback={message} act={act} />}</div></>
}

type PlayProps = {
  state: State
  file: CaseFile
  progress: NonNullable<State['progress']>
  act: GameAction
  disabled: boolean
}

function FullScreenButton() {
  const [fullscreen, setFullscreen] = useState(() => Boolean(document.fullscreenElement))
  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  return <button onClick={() => {
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
    void change.catch(() => setFullscreen(Boolean(document.fullscreenElement)))
  }}>{fullscreen ? 'Exit full screen' : 'Full screen'}</button>
}

function RoundPlay({ roomId, ...props }: PlayProps & { roomId: string }) {
  const { state, act, disabled } = props
  const roster = state.teamIndex === null ? [] : state.teams[state.teamIndex].roster ?? []
  const [selectedId, setSelectedId] = useState('')
  const selected = roster.find(member => member.id === selectedId)
  const canPlay = roster.length === 0 || selectedId === 'team' || Boolean(selected)
  const recordedAction: GameAction = (action, args) =>
    act(action, selected ? { ...args, memberId: selected.id } : args)
  return <>
    {roster.length > 0 && <div className="panel turn-panel">
      <label>Who’s taking this turn?<select value={selected ? selected.id : selectedId === 'team' ? 'team' : ''}
        onChange={event => setSelectedId(event.target.value)}>
        <option value="" disabled>Choose a player</option>
        {roster.map(member => <option value={member.id} key={member.id}>{member.name}{member.role ? ' · ' + roleLabel(member.role, state.game) : ''}</option>)}
        <option value="team">Team effort</option>
      </select></label>
      <p>{selected ? 'Actions on this board are being recorded for ' + selected.name + '. Switch names when you hand over.'
        : selectedId === 'team' ? 'This turn counts towards team progress. Choose your name to record your individual contribution.'
        : 'Select a name or Team effort to start. Hand over the board after each task.'}</p>
    </div>}
    {state.phase === 'tiebreak' ? <TieBreak it={Boolean(props.file.it)} act={recordedAction} disabled={disabled || !canPlay} />
      : <Play roomId={roomId} {...props} act={recordedAction} disabled={disabled || !canPlay} />}
  </>
}

function Play({ roomId, ...props }: PlayProps & { roomId: string }) {
  const { state, file } = props
  const it = Boolean(file.it)
  const slot = state.board?.slot
  const round = String(state.round)
  const briefingKey = storageKey(roomId) + ':briefing'
  const [briefingOpen, setBriefingOpen] = useState(() => sessionStorage.getItem(briefingKey) !== round)
  const briefingButton = useRef<HTMLButtonElement>(null)
  const [tab, setTab] = useState<'evidence' | 'accounts'>('evidence')
  const [roles, setRoles] = useState(false)
  const desk = slot === 'combined' ? tab : slot
  const points = state.teamIndex === null ? 0 : state.teams[state.teamIndex].points
  const dismissBriefing = () => {
    sessionStorage.setItem(briefingKey, round)
    setBriefingOpen(false)
    briefingButton.current?.focus()
  }
  return <>
    <div className="case-heading">
      <div><p className="eyebrow">{file.period} · Round {state.round}</p><h1>{file.title}</h1></div>
      <div className="button-row">
        <button ref={briefingButton} aria-expanded={briefingOpen} aria-controls="round-briefing"
          onClick={briefingOpen ? dismissBriefing : () => setBriefingOpen(true)}>How to play</button>
        <button aria-expanded={roles} onClick={() => setRoles(!roles)}>{roles ? 'Hide roles' : 'Team roles'}</button>
      </div>
    </div>
    <RoundBriefing it={it} slot={slot} open={briefingOpen} onContinue={dismissBriefing} />
    <ol className="case-progress" aria-label="Investigation progress">
      {(it ? ['Match tickets', 'Classify faults', 'Plan recovery', 'Submit diagnosis'] : ['Match records', 'Classify differences', 'Reconcile accounts', 'Submit verdict']).map((step, index) =>
        <li key={step} className={index < points ? 'complete' : index === points ? 'current' : ''}
          aria-current={index === points ? 'step' : undefined}>
          <span aria-hidden="true">{index < points ? '✓' : index + 1}</span>
          {step}{index < points && <span className="sr-only"> verified</span>}
        </li>)}
    </ol>
    {roles && <section className="panel roles"><h2>{points >= 1 ? 'Rotate roles' : 'Assign team roles'}</h2><ul>{state.duty?.map(role => <li key={role}>{role}</li>)}</ul></section>}
    {slot === 'combined' && <nav className="desk-tabs" aria-label="Activity desk">
      <button aria-pressed={tab === 'evidence'} onClick={() => setTab('evidence')}>Evidence <span>{state.inbox.length}</span></button>
      <button aria-pressed={tab === 'accounts'} onClick={() => setTab('accounts')}>{it ? 'Recovery' : 'Accounts'}</button>
    </nav>}
    <div hidden={desk !== 'evidence'}>
      {(slot === 'evidence' || slot === 'combined') && <><Matching {...props} points={points} /><Exchange {...props} /></>}
    </div>
    <div hidden={desk !== 'accounts'}>
      {(slot === 'accounts' || slot === 'combined') && <><Classify {...props} points={points} />{it ? <Recovery {...props} points={points} /> : <Reconcile {...props} points={points} />}<Verdict {...props} points={points} /></>}
    </div>
  </>
}

const deskInstructions: Record<Slot, string> = {
  evidence: 'On this board, match documents and check incoming clues. Tell your Accounts Desk which records support the case.',
  accounts: 'On this board, classify differences, balance the accounts and submit the verdict. Check your reasoning with your Evidence Desk.',
  combined: 'Use the Evidence tab to match records and exchange clues. Switch to Accounts to reconcile and submit.',
}

function RoundBriefing({ it, slot, open, onContinue }: {
  it: boolean
  slot?: Slot | null
  open: boolean
  onContinue: () => void
}) {
  return <section id="round-briefing" className="panel round-briefing" aria-labelledby="briefing-title" hidden={!open}>
    <h2 id="briefing-title">Your mission</h2>
    {it ? <><p>A campus help desk has several open tickets. Work together to identify the priority fault, verify the evidence and get the classroom working again.</p>
      <ol className="briefing-steps">
        <li><strong>Match the tickets.</strong> Tap a first-check card, then tap the ticket it fits.</li>
        <li><strong>Classify the symptoms.</strong> Sort them into connection, power or sign-in.</li>
        <li><strong>Share and challenge clues.</strong> Check the dates, references and test results. A rival can send a misleading report.</li>
        <li><strong>Restore service.</strong> Put three recovery steps in order. Attach two reliable reports and submit your diagnosis.</li>
      </ol>
      <p className="briefing-desk">{slot === 'evidence' ? 'Your desk handles the tickets and clue exchange. Share the verified reports with your Recovery Desk.' : slot === 'accounts' ? 'Your desk handles the fault categories, recovery and diagnosis. Ask your Evidence Desk for verified reports.' : 'Use Evidence for ticket checks and the clue exchange. Use Recovery to classify faults and submit your diagnosis.'}</p></> : <>
    <p>Northline Trading’s bank statement and cash book show different balances. Work as a team to find out why and prove what the balances should be.</p>
    <ol className="briefing-steps">
      <li><strong>Match the records.</strong> Tap or drag a document to its bank statement line. Check the dates and references, then verify your matches.</li>
      <li><strong>Classify and reconcile.</strong> Decide what caused each difference. Enter the adjustments and check that both updated balances agree.</li>
      <li><strong>Exchange clues.</strong> Send or request records when the exchange opens. If a clue looks like a decoy, challenge it based on its date, reference or status.</li>
      <li><strong>Submit your verdict.</strong> Attach two reliable records and choose the explanation. The first team to submit a fully verified verdict wins.</li>
    </ol>
    {slot && <p className="briefing-desk">{deskInstructions[slot]}</p>}</>}
    <button className="primary" onClick={onContinue}>Continue to activity</button>
  </section>
}

function Matching({ file, progress, act, disabled, points }: PlayProps & { points: number }) {
  const it = Boolean(file.it)
  const [chosen, setChosen] = useState('')
  const touch = useRef<{ x: number; y: number } | null>(null)
  const pair = async (bankId: string, id: string) => {
    if (disabled || !file.documents.some(card => card.id === id)) return
    if (await act('match', { bankId, cardId: id })) setChosen('')
  }
  const drop = (event: DragEvent, bankId: string) => {
    event.preventDefault()
    void pair(bankId, event.dataTransfer.getData('text/plain'))
  }
  function startTouch(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
    event.currentTarget.setPointerCapture(event.pointerId)
    touch.current = { x: event.clientX, y: event.clientY }
  }
  function finishTouch(event: PointerEvent<HTMLButtonElement>, cardId: string) {
    const start = touch.current
    touch.current = null
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) < 12) return
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-bank-row]')
    if (row?.dataset.bankRow) {
      event.preventDefault()
      void pair(row.dataset.bankRow, cardId)
    }
  }
  return <section className="panel">
    <div className="section-heading"><div><p className="eyebrow">Checkpoint 1</p><h2>{it ? 'Match the support tickets' : 'Match the records'}</h2></div>{points >= 1 && <span className="verified">Checkpoint passed</span>}</div>
    <p>{it ? 'Tap a first-check card, then tap the ticket it fits. You can also drag the card to the ticket.' : 'Select a document, then tap its statement line. You can also drag a document to the matching line.'}</p>
    <div className="matching-grid">
      <div><h3>{it ? 'First checks' : 'Source documents'}</h3><div className="record-list">{file.documents.map(card => <EvidenceCard key={card.id} card={card} showAmount={!it} selected={chosen === card.id}>
        <button className="document-picker" draggable={!disabled} disabled={disabled} aria-pressed={chosen === card.id}
          onPointerDown={startTouch} onPointerUp={event => finishTouch(event, card.id)} onPointerCancel={() => { touch.current = null }}
          onDragStart={event => { event.dataTransfer.setData('text/plain', card.id); setChosen(card.id) }}
          onClick={() => setChosen(current => current === card.id ? '' : card.id)}>
          {chosen === card.id ? 'Selected' : it ? 'Select check' : 'Select document'}<span className="sr-only"> {card.reference}</span>
        </button>
      </EvidenceCard>)}</div></div>
      <div><h3>{it ? 'Open tickets' : 'Bank statement'}</h3><div className="record-list">{file.bankRows.map(row => {
        const match = file.documents.find(card => card.id === progress.matches[row.id])
        return <div key={row.id} data-bank-row={row.id} onDragOver={event => { if (!disabled) event.preventDefault() }} onDrop={event => drop(event, row.id)}>
          <EvidenceCard card={row} showAmount={!it}><button disabled={disabled || !chosen} onClick={() => void pair(row.id, chosen)}>{match ? 'Paired: ' + match.reference : it ? 'Pair to this ticket' : 'Pair to this line'}<span className="sr-only"> {row.reference}</span></button></EvidenceCard>
        </div>
      })}</div></div>
    </div>
    <button className="primary" disabled={disabled || Object.keys(progress.matches).length !== file.bankRows.length} onClick={() => void act('checkMatches')}>Verify matches</button>
  </section>
}

function Exchange({ state, file, progress, act, disabled }: PlayProps) {
  const it = Boolean(file.it)
  const [comparisonId, setComparisonId] = useState('')
  const [referenceId, setReferenceId] = useState('')
  const comparison = state.inbox.find(clue => clue.card.id === comparisonId)
  const otherClues = state.inbox.filter(clue => clue.card.id !== comparisonId).map(clue => clue.card)
  const recordGroups = [
    { label: it ? 'Support tickets' : 'Bank statement', cards: file.bankRows },
    { label: it ? 'First checks' : 'Source documents', cards: file.documents },
    { label: 'Other received clues', cards: otherClues },
  ]
  const reference = recordGroups.flatMap(group => group.cards).find(card => card.id === referenceId)
  const comparisonPanel = useRef<HTMLElement>(null)
  return <section className="panel">
    <div className="section-heading"><div><h2>Clue exchange</h2><p>{state.exchangeOpen ? 'Send your required records. Compare incoming evidence before using it.' : 'The teacher’s timer opens sending and requests. Any missing required records are released automatically.'}</p></div></div>
    <h3>Received evidence <span className="counter">{state.inbox.length}</span></h3>
    {state.inbox.length === 0 && <p>No clues received yet.</p>}
    <div className="card-grid">{state.inbox.map(({ from, card }) => <EvidenceCard key={card.id} card={card} showAmount={!it}>
      <p>From {state.teams[from]?.name}</p>
      <button type="button" aria-pressed={card.id === comparisonId} onClick={() => {
        setComparisonId(card.id)
        if (referenceId === card.id) setReferenceId('')
        if (comparisonPanel.current) comparisonPanel.current.focus()
      }}>Compare this clue<span className="sr-only"> {card.reference}</span></button>
      <label>Challenge reason<select value={progress.challenged[card.id] ?? ''} disabled={disabled} onChange={event => void act('challenge', { cardId: card.id, reason: event.target.value })}>
        <option value="" disabled>Choose if suspect</option>{challengeReasons.map(([id, reason]) => <option key={id} value={id}>{reason}</option>)}
      </select></label>
      {progress.challenged[card.id] && <span className="verified">Challenge recorded</span>}
    </EvidenceCard>)}</div>
    {state.inbox.length > 0 && <section className="evidence-lab" ref={comparisonPanel} tabIndex={-1} aria-labelledby="compare-heading">
      <h3 id="compare-heading">Evidence comparison</h3>
      {!comparison ? <p>Choose a received clue above to compare {it ? 'its date and reference' : 'its date, reference and amount'} against your records.</p> : <>
        <label>Compare with<select value={reference ? reference.id : ''} onChange={event => setReferenceId(event.target.value)}>
          <option value="">Choose a record</option>
          {recordGroups.map(({ label, cards }) =>
            cards.length > 0 && <optgroup key={label} label={label}>
              {cards.map(card => <option value={card.id} key={card.id}>{card.title} · {card.reference}</option>)}
            </optgroup>)}
        </select></label>
        <div className="matching-grid">
          <div><h4>Received clue</h4><EvidenceCard card={comparison.card} showAmount={!it} /></div>
          {reference && <div><h4>Comparison record</h4><EvidenceCard card={reference} showAmount={!it} /></div>}
        </div>
        {reference && <ul className="compare-fields" aria-label="Comparison">
          <li>{comparison.card.reference === reference.reference ? 'Same reference' : 'Different references'}</li>
          <li>{comparison.card.date === reference.date ? 'Same date' : 'Different dates'}</li>
          {!it && <li>{comparison.card.amount === reference.amount ? 'Same amount' : 'Different amounts'}</li>}
        </ul>}
      </>}
    </section>}
    <h3>Send and request records</h3>
    <div className="button-row">{state.teams.map((team, index) => index === state.teamIndex ? null : <button
      key={index} disabled={disabled || !state.exchangeOpen || state.teams[state.teamIndex ?? 0].requests.includes(index)}
      onClick={() => void act('requestClue', { to: index })}>
      {state.teams[state.teamIndex ?? 0].requests.includes(index) ? 'Requested from ' : 'Request from '}{team.name}
    </button>)}</div>
    {state.teams.some(team => state.teamIndex !== null && team.requests.includes(state.teamIndex)) && <p className="note">
      Request received from {state.teams.filter(team => state.teamIndex !== null && team.requests.includes(state.teamIndex)).map(team => team.name).join(', ')}.
    </p>}
    <div className="card-grid">{state.outbound.map(({ to, card, sent }) => <EvidenceCard key={card.id + to} card={card} showAmount={!it}>
      <button disabled={disabled || !state.exchangeOpen || sent} onClick={() => void act('sendClue', { to, cardId: card.id })}>{sent ? 'Delivered to ' : 'Send to '}{state.teams[to]?.name}</button>
    </EvidenceCard>)}</div>
    {state.decoyChoices.length > 0 && <details className="decoys"><summary>Send an optional decoy</summary>
      <p>Your team can send one misleading record. Rival teams can challenge it.</p>
      <div className="card-grid">{state.decoyChoices.flatMap(({ to, cards }) => cards.map(card => <EvidenceCard key={card.id + to} card={card} showAmount={!it}>
        <button disabled={disabled || !state.exchangeOpen} onClick={() => {
          if (window.confirm('Use your one decoy on ' + state.teams[to]?.name + '?')) void act('sendClue', { to, cardId: card.id, decoy: true })
        }}>Send decoy to {state.teams[to]?.name}</button>
      </EvidenceCard>))}</div>
    </details>}
  </section>
}

function Classify({ file, progress, act, disabled, points }: PlayProps & { points: number }) {
  return <section className="panel">
    <div className="section-heading"><div><p className="eyebrow">Checkpoint 2</p><h2>{file.it ? 'Classify the faults' : 'Classify the differences'}</h2></div>{points >= 2 && <span className="verified">Checkpoint passed</span>}</div>
    {!file.it && <details><summary>Inspect the cash book</summary>
      <table><thead><tr><th>Row</th><th>Entry</th><th>Reference</th><th>Amount</th></tr></thead><tbody>
        {file.cashRows.map(row => <tr key={row.row}><td>{row.row}</td><td>{row.label}</td><td><code>{row.reference}</code></td><td>{money(row.amount)}</td></tr>)}
      </tbody></table>
    </details>}
    <div className="findings">{file.findings.map(finding => <label key={finding.id}>
      <span>{finding.label}<small>{finding.reference}</small></span>
      <select value={progress.sorting[finding.id] ?? ''} disabled={disabled} onChange={event => void act('classify', { id: finding.id, value: event.target.value })}>
        <option value="" disabled>Choose category</option>
        {file.it ? <><option value="connection">Network connection</option><option value="power">Power</option><option value="access">Sign-in and access</option></>
          : <><option value="error">Cash-book error</option><option value="unrecorded">Unrecorded entry</option><option value="timing">Timing difference</option></>}
      </select>
    </label>)}</div>
    {points < 1 && <p className="note">Verify matches at the Evidence desk before checking these categories.</p>}
    <button className="primary" disabled={disabled || points < 1 || Object.keys(progress.sorting).length !== file.findings.length} onClick={() => void act('checkSorting')}>Verify categories</button>
  </section>
}

const fields = [
  ['duplicate', 'Reverse supplier payment'],
  ['fee', 'Record bank service charge'],
  ['book', 'Adjusted cash-book balance'],
  ['deposit', 'Adjust for deposit in transit'],
  ['bank', 'Reconciled bank balance'],
]

function Reconcile({ file, progress, act, disabled, points }: PlayProps & { points: number }) {
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [localError, setLocalError] = useState('')
  const [activeField, setActiveField] = useState('')
  const [keypad, setKeypad] = useState(false)
  const valueOf = (key: string) => draft[key] ?? (progress.entries[key] === undefined ? '' : (progress.entries[key] / 100).toFixed(2))
  function enterKey(key: string) {
    if (!activeField || disabled) return
    const value = valueOf(activeField)
    if (key === '±') setDraft({ ...draft, [activeField]: value.startsWith('-') ? value.slice(1) : '-' + value })
    else if (key === '⌫') setDraft({ ...draft, [activeField]: value.slice(0, -1) })
    else if (value.length < 12 && (key !== '.' || !value.includes('.'))) setDraft({ ...draft, [activeField]: value + key })
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const values = Object.fromEntries(fields.map(([key]) => [key, parsePounds(valueOf(key))]))
    if (Object.values(values).some(value => value === null)) {
      setLocalError('Enter each amount in pounds with up to two decimal places. Use a minus sign for deductions.')
      return
    }
    setLocalError('')
    if (await act('saveEntries', { values })) setDraft({})
  }
  const control = ([key, label]: string[]) => <label className="money-field" key={key}><span>{label}</span><span className="pound-input"><span>£</span><input
    aria-label={label} type="text" inputMode="decimal" maxLength={12} placeholder="0.00" autoComplete="off" value={valueOf(key)}
    disabled={disabled} onFocus={() => setActiveField(key)} onChange={event => setDraft({ ...draft, [key]: event.target.value })} /></span></label>
  return <section className="panel">
    <div className="section-heading"><div><p className="eyebrow">Checkpoint 3</p><h2>Reconcile the accounts</h2></div>{points >= 3 && <span className="verified">Checkpoint passed</span>}</div>
    <p>Enter amounts in pounds. Use a minus sign for deductions.</p>
    <form onSubmit={event => void submit(event)}>
      <div className="matching-grid">
        <fieldset><legend>Cash book · {money(file.bookClose)}</legend>{fields.slice(0, 3).map(control)}</fieldset>
        <fieldset><legend>Bank statement · {money(file.bankClose)}</legend>{fields.slice(3).map(control)}</fieldset>
      </div>
      <div><button type="button" aria-expanded={keypad} onClick={() => {
        if (!activeField) setActiveField(fields[0][0])
        setKeypad(!keypad)
      }}>{keypad ? 'Hide number pad' : 'Show number pad'}</button></div>
      {keypad && <div className="number-pad">
        <strong>{fields.find(([key]) => key === activeField)?.[1]}</strong>
        <output aria-live="polite">£{valueOf(activeField) || '0.00'}</output>
        <div>{['7', '8', '9', '4', '5', '6', '1', '2', '3', '±', '0', '.', '⌫'].map(key => <button
          type="button" disabled={disabled} key={key} aria-label={key === '⌫' ? 'Delete last character' : key === '±' ? 'Change sign' : key}
          onClick={() => enterKey(key)}>{key}</button>)}</div>
      </div>}
      <div className="button-row"><button className="primary" disabled={disabled || points < 2}>Verify balances</button>
        {Object.keys(draft).length > 0 && <button type="button" onClick={() => { setDraft({}); setLocalError('') }}>Restore saved amounts</button>}</div>
      <Feedback text={localError} />
    </form>
  </section>
}

function Recovery({ file, progress, points, act, disabled }: PlayProps & { points: number }) {
  const keys = ['first', 'second', 'third']
  const [draft, setDraft] = useState<number[] | null>(null)
  const order = draft ?? keys.flatMap(key => progress.entries[key] === undefined ? [] : [progress.entries[key]])
  const steps = file.it?.recovery ?? []
  return <section className="panel">
    <div className="section-heading"><div><p className="eyebrow">Checkpoint 3</p><h2>Put the recovery steps in order</h2></div>{points >= 3 && <span className="verified">Checkpoint passed</span>}</div>
    <p>Tap three actions in the order you would carry them out. Tap a chosen step to remove it.</p>
    <ol className="recovery-order">{keys.map((key, index) => {
      const step = steps.find(item => item.id === order[index])
      return <li key={key}>{step
        ? <button disabled={disabled} onClick={() => setDraft(order.filter(id => id !== step.id))}>{step.label}<span className="sr-only"> Remove step</span></button>
        : <span>Choose {key} step</span>}</li>
    })}</ol>
    <div className="record-list">{steps.filter(step => !order.includes(step.id)).map(step => <button key={step.id} disabled={disabled || order.length === 3}
      onClick={() => setDraft([...order, step.id])}>{step.label}</button>)}</div>
    <button className="primary" disabled={disabled || points < 2 || order.length !== 3} onClick={async () => {
      if (await act('saveRecovery', { order })) setDraft(null)
    }}>Verify recovery plan</button>
  </section>
}

function Verdict({ state, file, progress, points, act, disabled }: PlayProps & { points: number }) {
  const [cause, setCause] = useState('')
  return <section className="panel">
    <h2>{file.it ? 'Submit your diagnosis' : 'Submit your verdict'}</h2><p>{file.it ? 'Attach the two reliable reports that support the priority incident diagnosis.' : 'Attach two reliable records and explain what caused the difference.'}</p>
    {state.inbox.length === 0 && <p className="note">The verification records arrive through the clue exchange.</p>}
    <div className="card-grid">{state.inbox.map(({ card }) => <EvidenceCard key={card.id} card={card} showAmount={!file.it} selected={progress.evidence.includes(card.id)}>
      <button aria-pressed={progress.evidence.includes(card.id)}
        disabled={disabled || (progress.evidence.length >= 2 && !progress.evidence.includes(card.id))} onClick={() => void act('attach', { cardId: card.id })}>
        {progress.evidence.includes(card.id) ? 'Remove from verdict' : 'Attach to verdict'}
      </button>
    </EvidenceCard>)}</div>
    <fieldset><legend>Which explanation fits your records?</legend>
      {(file.it?.causes ?? verdictReasons.map(([id, label]) => ({ id, label }))).map(({ id, label }) => <label className="choice" key={id}><input type="radio" name="cause" checked={cause === id} onChange={() => setCause(id)} disabled={disabled} />{label}</label>)}
    </fieldset>
    <button className="primary" disabled={disabled || points < 3 || progress.evidence.length !== 2 || !cause}
      onClick={() => void act('verdict', { cause })}>{file.it ? 'Submit diagnosis' : 'Submit verdict'}</button>
  </section>
}

function TieBreak({ act, disabled, it }: { act: GameAction; disabled: boolean; it: boolean }) {
  const [choice, setChoice] = useState('')
  const answers = it ? [['local', 'Check the affected PC’s connection'], ['provider', 'Assume the internet provider is down'], ['building', 'Restart the building router']]
    : [['error', 'Cash-book error'], ['unrecorded', 'Unrecorded charge'], ['timing', 'Timing difference']]
  return <section className="panel"><p className="eyebrow">Final minute</p><h1>Tie-break</h1>
    <fieldset><legend>{it ? 'One PC cannot open a website, but nearby PCs can. What should you check first?' : 'A deposit is already in the cash book. The bank clears it the next day. What is this?'}</legend>
      {answers.map(([id, label]) => <label className="choice" key={id}><input
        type="radio" name="tie" checked={choice === id} disabled={disabled} onChange={() => setChoice(id)} />{label}</label>)}
    </fieldset>
    <button className="primary" disabled={disabled || !choice} onClick={() => void act('tie', { answer: choice })}>Submit answer</button>
  </section>
}
