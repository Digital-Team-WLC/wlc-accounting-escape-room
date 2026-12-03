import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, errorText, request, type GameAction, type Snapshot } from './api'

type SessionOptions = {
  roomId: string
  token: string
  host: boolean
  initial?: Snapshot
  onAccessLost: (error: ApiError) => void
}

export function useSession({ roomId, token, host, initial, onAccessLost }: SessionOptions) {
  const [snapshot, setSnapshot] = useState(initial)
  const current = useRef(initial)
  const [offset, setOffset] = useState(initial ? initial.serverNow - Date.now() : 0)
  const [online, setOnline] = useState(true)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const actionPending = useRef(false)

  const accept = useCallback((next: Snapshot, sent: number) => {
    setOnline(true)
    setOffset(next.serverNow - (sent + Date.now()) / 2)
    if (next.state && (!current.current || next.revision >= current.current.revision)) {
      current.current = next
      setSnapshot(next)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let nextHeartbeat = 0
    let failures = 0

    async function sync() {
      if (controller.signal.aborted) return
      const sent = Date.now()
      const active = current.current
      try {
        const beat = !host && sent >= nextHeartbeat
        const next = await request<Snapshot>({
          type: 'sync', roomId, token, host, heartbeat: beat,
          knownRevision: active?.revision, knownExchange: active?.state?.exchangeOpen,
        }, controller.signal)
        if (controller.signal.aborted) return
        if (beat) nextHeartbeat = Date.now() + 12_000
        accept(next, sent)
        failures = 0
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
          onAccessLost(error)
          return
        }
        setOnline(false)
        failures += 1
      }
      const phase = current.current?.state?.phase
      const delay = failures ? Math.min(15_000, 2000 * failures) : phase === 'finished' ? 3500 : 2000
      timer = setTimeout(sync, delay)
    }
    void sync()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [roomId, token, host, accept, onAccessLost])

  const act: GameAction = async (action, args = {}) => {
    const round = current.current?.state?.round
    if (round === undefined || actionPending.current) return false
    actionPending.current = true
    setBusy(true)
    setMessage('')
    const sent = Date.now()
    const payload = { type: 'action', roomId, token, host, action, args, round, actionId: crypto.randomUUID() }
    try {
      let result: Snapshot & { message: string }
      try {
        result = await request(payload)
      } catch (error) {
        if (error instanceof ApiError) throw error
        result = await request(payload)
      }
      accept(result, sent)
      setMessage(result.message)
      return true
    } catch (error) {
      setMessage(errorText(error))
      return false
    } finally {
      actionPending.current = false
      setBusy(false)
    }
  }
  return { state: snapshot?.state, online, offset, message, busy, act }
}
