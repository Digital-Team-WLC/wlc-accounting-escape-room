import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { State } from './api'

type CueKind = 'start' | 'lead' | 'warning' | 'win' | 'loss'
type Cue = { kind: CueKind; text: string }
type Seen = { round: number; intro: boolean; lead: number | null; warning: boolean; result: boolean }

const notes: Record<CueKind, number[]> = {
  start: [98, 146.83, 138.59],
  lead: [123.47, 164.81, 185],
  warning: [185, 123.47, 185],
  win: [130.81, 164.81, 196, 261.63],
  loss: [155.56, 110, 73.42],
}

function sound(context: AudioContext, cue: Cue) {
  const start = context.currentTime
  notes[cue.kind].forEach((frequency, index) => {
    const tone = context.createOscillator()
    const gain = context.createGain()
    const at = start + index * .17
    tone.type = index === 0 ? 'triangle' : 'sine'
    tone.frequency.setValueAtTime(frequency, at)
    tone.frequency.linearRampToValueAtTime(frequency * (cue.kind === 'win' ? 1.01 : .94), at + .58)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(.052, at + .065)
    gain.gain.exponentialRampToValueAtTime(.001, at + .68)
    tone.connect(gain).connect(context.destination)
    tone.start(at)
    tone.stop(at + .7)
  })
  if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
    const voice = new SpeechSynthesisUtterance(cue.text)
    voice.lang = 'en-GB'
    voice.rate = .86
    voice.pitch = .75
    voice.volume = .8
    window.speechSynthesis.speak(voice)
  }
}

const joke: Record<string, string> = {
  'Matches verified. Rotate roles.': 'Even the clipboard is impressed.',
  'Findings verified': 'That detective badge is looking well earned.',
  'Balances verified. Attach your evidence and submit.': 'Somewhere, a calculator just breathed a sigh of relief.',
  'Recovery sequence verified. Attach your evidence.': 'The help desk can put the emergency biscuits away.',
  'Check the statement dates and references on each pair.': 'The numbers are playing hide-and-seek. You’re getting warmer.',
  'Recheck the signs of the adjustments and your two closing balances.': 'A minus sign may have tried to sneak past security.',
  'Verdict accepted': 'Case closed. The paperwork can finally take a break.',
}

export function gameFeedback(message: string) {
  return joke[message] ? message + ' ' + joke[message] : message
}

const freshRound = (round: number): Seen => ({ round, intro: false, lead: null, warning: false, result: false })

export function RoundEffects({ state, offset }: { state: State; offset: number }) {
  const [enabled, setEnabled] = useState(false)
  const [starting, setStarting] = useState(false)
  const [visual, setVisual] = useState<Cue>()
  const [confetti, setConfetti] = useState(false)
  const context = useRef<AudioContext | null>(null)
  const seen = useRef(freshRound(state.round))
  const clear = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const confettiTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => {
    clearTimeout(clear.current)
    clearTimeout(confettiTimer.current)
    const audio = context.current
    context.current = null
    if (audio && audio.state !== 'closed') {
      void audio.close().catch(() => {})
      window.speechSynthesis?.cancel()
    }
  }, [])

  useEffect(() => {
    if (seen.current.round !== state.round) {
      seen.current = freshRound(state.round)
      clearTimeout(clear.current)
      clearTimeout(confettiTimer.current)
      setVisual(undefined)
      setConfetti(false)
    }

    const emit = (cue: Cue) => {
      setVisual(cue)
      clearTimeout(clear.current)
      clear.current = setTimeout(() => setVisual(undefined), 5400)
      if (cue.kind === 'win') {
        setConfetti(true)
        clearTimeout(confettiTimer.current)
        confettiTimer.current = setTimeout(() => setConfetti(false), 3900)
      }
      const audio = context.current
      if (enabled && audio?.state === 'running') sound(audio, cue)
    }

    const inspect = () => {
      const book = seen.current
      if (state.phase === 'finished' && !book.result) {
        book.result = true
        if (state.winner !== null) {
          const winner = state.teams[state.winner]?.name ?? 'The winning team'
          if (state.teamIndex !== null && state.teamIndex !== state.winner) emit({ kind: 'loss', text: winner + ' wins. Your team lost this round.' })
          else emit({ kind: 'win', text: state.teamIndex === null ? winner + ' wins!' : 'You win!' })
        }
        return
      }
      if (state.phase !== 'playing') return
      if (!book.intro) {
        book.intro = true
        emit({ kind: 'start', text: 'Round ' + state.round + ' begins.' })
        return
      }
      const remaining = state.deadline - (Date.now() + offset)
      if (!book.warning && remaining > 0 && remaining <= 300_000) {
        book.warning = true
        const minutes = Math.ceil(remaining / 60_000)
        emit({ kind: 'warning', text: minutes + (minutes === 1 ? ' minute remaining.' : ' minutes remaining.') })
        return
      }
      const top = Math.max(0, ...state.teams.map(team => team.points))
      const leaders = state.teams.map((team, index) => team.points === top ? index : -1).filter(index => index >= 0)
      const leader = top > 0 && leaders.length === 1 ? leaders[0] : null
      if (leader !== book.lead) {
        book.lead = leader
        if (leader !== null) emit({ kind: 'lead', text: state.teams[leader].name + ' is in the lead.' })
      }
    }

    inspect()
    if (state.phase !== 'playing') return
    const timer = setInterval(inspect, 400)
    return () => clearInterval(timer)
  }, [state, offset, enabled])

  const toggleAudio = async () => {
    const prior = context.current
    if (prior) {
      context.current = null
      setEnabled(false)
      window.speechSynthesis?.cancel()
      await prior.close().catch(() => {})
      return
    }
    if (typeof AudioContext === 'undefined') return
    let audio: AudioContext | undefined
    try {
      setStarting(true)
      audio = new AudioContext()
      context.current = audio
      await audio.resume()
      if (audio !== context.current) return
      setEnabled(true)
      sound(audio, { kind: 'start', text: visual?.text ?? 'Game sound on.' })
    } catch {
      if (audio === context.current) context.current = null
      if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
    } finally {
      setStarting(false)
    }
  }

  return <>
    {typeof AudioContext !== 'undefined' && <button type="button" aria-pressed={enabled} disabled={starting} title="Music has its own control"
      onClick={() => void toggleAudio()}>{enabled ? 'Mute announcements' : 'Play announcements'}</button>}
    {visual && <div className={'round-cue round-cue-' + visual.kind} key={visual.text} role="status">{visual.text}</div>}
    {confetti && <div className="confetti" aria-hidden="true">{Array.from({ length: 38 }, (_, index) =>
      <i key={index} style={{
        '--x': (index * 97 % 100) + '%',
        '--delay': (index % 9) * .068 + 's',
        '--spin': (index % 2 ? 1 : -1) * (210 + index * 31) + 'deg',
        '--drift': ((index * 79 % 135) - 67) + 'px',
        '--colour': ['#e3b348', '#55bd96', '#ff8266', '#83a4ed', '#a7edcf'][index % 5],
      } as CSSProperties} />
    )}</div>}
  </>
}
