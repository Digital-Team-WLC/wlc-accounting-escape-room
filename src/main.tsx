import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BoardLobby } from './board'
import { Header } from './components'
import { Teacher } from './teacher'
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
  const host = /^#\/teacher(?:\/([a-f0-9]{64}))?\/?$/.exec(hash)
  if (host) return <Teacher invite={host[1] ?? ''} />
  return <><Header label="Accounting escape room" /><main className="welcome">
    <section className="hero">
      <div className="hero-copy">
        <p className="eyebrow">AAT Level 2 · Bookkeeping Controls</p>
        <h1>The Missing<br />Balance</h1>
        <p>A bank statement and a cash book disagree. Work as a team to match the records, verify the clues and reconcile the accounts before your rivals.</p>
        <div className="welcome-link"><strong>Joining a match?</strong><span>Open the board link your teacher gives you.</span></div>
      </div>
      <div className="ledger-art" aria-hidden="true"><span>Northline Trading</span><strong>Bank reconciliation</strong>
        <div className="ledger-lines">{Array.from({ length: 6 }, (_, i) => <div key={i}><i /><i /><i /></div>)}</div>
        <div className="ledger-total"><span>Closing balance</span><b>£ ———</b></div>
      </div>
    </section>
  </main></>
}

createRoot(document.getElementById('root')!).render(<App />)
