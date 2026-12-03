import { useEffect, useState, type ReactNode } from 'react'
import { money, phaseLabel, type Card, type State } from './api'

export function Header({ label, online = true, children }: { label: string; online?: boolean; children?: ReactNode }) {
  return <header className="top">
    <div className="top-inner">
      <div className="identity"><span className="brand" aria-hidden="true">£</span><div><strong>The Missing Balance</strong><small>West London College · {label}</small></div></div>
      <div className="top-controls">{!online && <span className="connection" role="status">Reconnecting…</span>}{children}</div>
    </div>
  </header>
}

export function Clock({ state, offset }: { state: State; offset: number }) {
  const [local, setLocal] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setLocal(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  const remaining = state.phase === 'paused' ? state.frozen : state.deadline - (local + offset)
  const seconds = Math.max(0, Math.ceil(remaining / 1000))
  if (state.phase === 'lobby' || state.phase === 'finished') return <span className="status-chip">{phaseLabel[state.phase]}</span>
  return <span className={'clock' + (seconds <= 60 ? ' urgent' : '')} aria-label="Time remaining">
    {Math.floor(seconds / 60).toString().padStart(2, '0')}:{(seconds % 60).toString().padStart(2, '0')}
    {state.phase === 'paused' && <small>Paused</small>}
  </span>
}

export function Scoreboard({ state }: { state: State }) {
  return <div className="scoreboard" aria-label="Team progress">
    {state.teams.map((team, index) => <div className={'score' + (index === state.teamIndex ? ' own' : '')} key={team.name}>
      <span>{team.name}{index === state.teamIndex && <small> · Your team</small>}</span>
      <span className="pips" aria-label={team.points + ' of 3 checkpoints'}>{[1, 2, 3].map(point => <i className={point <= team.points ? 'filled' : ''} key={point} />)}</span>
    </div>)}
  </div>
}

export function EvidenceCard({ card, children, selected }: { card: Card; children?: ReactNode; selected?: boolean }) {
  return <article className={'record' + (selected ? ' selected' : '')}>
    <div className="record-head"><strong>{card.title}</strong><span>{money(card.amount)}</span></div>
    <div className="record-meta"><code>{card.reference}</code><time dateTime={card.date}>{card.date.split('-').reverse().join('/')}</time></div>
    {card.note && <p>{card.note}</p>}
    {children}
  </article>
}

export function Feedback({ text }: { text: string }) {
  return <div className="feedback" role="status">{text}</div>
}

export function Results({ state }: { state: State }) {
  const winner = state.winner === null ? null : state.teams[state.winner]?.name
  return <>
    <section className="result-banner">
      <p className="eyebrow">Round {state.round} complete</p>
      <h1>{winner ? winner + ' wins' : 'Round complete'}</h1>
      <p>{state.resultReason}</p>
    </section>
    {state.solutionSets.map(solution => <section className="panel" key={solution.name}>
      <h2>{solution.name} · Reconciliation</h2>
      <dl className="solution">
        <div><dt>Reverse duplicate payment</dt><dd>{money(solution.entries.duplicate)}</dd></div>
        <div><dt>Record bank charge</dt><dd>{money(solution.entries.fee)}</dd></div>
        <div><dt>Add deposit in transit</dt><dd>{money(solution.entries.deposit)}</dd></div>
        <div><dt>Adjusted cash book</dt><dd>{money(solution.entries.book)}</dd></div>
        <div><dt>Reconciled bank balance</dt><dd>{money(solution.entries.bank)}</dd></div>
      </dl>
      <div className="card-grid">{solution.genuine.map(card => <EvidenceCard key={card.id} card={card} />)}</div>
      {solution.decoys.length > 0 && <><h3>Decoys received</h3><div className="card-grid">{solution.decoys.map(card => <EvidenceCard key={card.id} card={card} />)}</div></>}
    </section>)}
  </>
}
