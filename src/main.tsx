import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BoardLobby } from './board'
import { Header } from './components'
import { Teacher } from './teacher'
import { gameTitle, type Game } from './api'
import './styles.css'

function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const update = () => setHash(location.hash)
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const room = /^#\/room\/([a-f0-9]{24})$/.exec(hash)?.[1]
  if (room) return <BoardLobby key={room} roomId={room} />
  const host = /^#\/teacher(?:\/([a-f0-9]{64}))?\/?(?:\?game=(accounting|it))?$/.exec(hash)
  if (host) return <Teacher invite={host[1] ?? ''} preferredGame={host[2] === 'it' ? 'it' : 'accounting'} />
  const selected = /^#\/game\/(accounting|it)$/.exec(hash)?.[1] as Game | undefined
  return <><Header label="Classroom escape rooms" /><main className="welcome">
    <div className="catalog-heading"><p className="eyebrow">West London College · Interactive whiteboards</p><h1>{selected ? gameTitle[selected] : 'Classroom escape rooms'}</h1>
      <p>{selected ? descriptions[selected] : 'Choose a subject, share a board link and race to solve the case.'}</p>
    </div>
    {selected ? <section className={'game-card game-' + selected}>
      <div className="game-symbol" aria-hidden="true">{selected === 'accounting' ? '£' : '>'}</div>
      <div><p className="eyebrow">{subjects[selected]}</p><h2>What teams do</h2>
        <ul>{activities[selected].map(item => <li key={item}>{item}</li>)}</ul>
        <div className="button-row"><a className="game-link" href={'#/teacher?game=' + selected}>Open teacher console</a><a href="#">Back to games</a></div>
      </div>
    </section> : <div className="game-catalog">
      {(['accounting', 'it'] as const).map(game => <a className={'game-card game-' + game} href={'#/game/' + game} key={game}>
        <span className="game-symbol" aria-hidden="true">{game === 'accounting' ? '£' : '>'}</span>
        <div><p className="eyebrow">{subjects[game]}</p><h2>{gameTitle[game]}</h2><p>{descriptions[game]}</p><strong>Explore game <span aria-hidden="true">→</span></strong></div>
      </a>)}
    </div>}
    <div className="welcome-link"><strong>Joining a match?</strong><span>Open the board link your teacher gives you.</span></div>
  </main></>
}

const subjects: Record<Game, string> = { accounting: 'Accounting · AAT Level 2', it: 'IT · Beginner' }
const descriptions: Record<Game, string> = {
  accounting: 'A bank statement and a cash book disagree. Verify the clues and reconcile the accounts before your rivals.',
  it: 'The classroom help desk is under pressure. Match support tickets, spot misleading reports and restore service before your rivals.',
}
const activities: Record<Game, string[]> = {
  accounting: ['Match bank records to source documents.', 'Classify differences and calculate the correct balances.', 'Exchange clues and submit an evidence-backed verdict.'],
  it: ['Match tickets to basic network, power and sign-in checks.', 'Put the recovery steps in order and check the outcome.', 'Exchange clues, challenge decoys and submit an evidence-backed diagnosis.'],
}

createRoot(document.getElementById('root')!).render(<App />)
