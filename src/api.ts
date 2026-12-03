export type Phase = 'lobby' | 'playing' | 'paused' | 'tiebreak' | 'finished'
export type Mode = 'duel' | 'campuses'
export type Game = 'accounting' | 'it'
export const gameTitle: Record<Game, string> = { accounting: 'The Missing Balance', it: 'Help Desk Lockdown' }
export type Slot = 'combined' | 'evidence' | 'accounts'
export type Card = { id: string; title: string; reference: string; date: string; amount: number; note?: string }
export const memberRoles = ['Document Matcher', 'Bookkeeper', 'Evidence Checker', 'Clue Messenger'] as const
export type MemberRole = (typeof memberRoles)[number]
const itRoles: Record<MemberRole, string> = {
  'Document Matcher': 'Ticket Matcher', Bookkeeper: 'Technician',
  'Evidence Checker': 'Evidence Checker', 'Clue Messenger': 'Comms Lead',
}
export const roleLabel = (role: MemberRole, game?: Game) => game === 'it' ? itRoles[role] : role
export type Contribution = { actions: number; checkpoints: number; firstMs: number | null; lastMs: number | null; lastAction: string }
export type Member = { id: string; name: string; role: MemberRole | null; archived?: boolean; contribution?: Contribution }
export type Team = { name: string; points: number; requests: number[]; rosterVersion?: number; roster?: Member[] }
export type Board = { id: string; label: string; team: number | null; slot: Slot | null; lastSeen: string | null }
export type Clue = { from: number; to: number; card: Card; decoy?: boolean; hidden?: boolean; release?: string }
export type Summary = { id: string; game?: Game; mode: Mode; phase: Phase; round: number }
export type ChatMessage = { id: string; team: number | null; text: string; at: number }
export type CaseFile = {
  title: string; period: string; bankClose: number; bookClose: number
  bankRows: Card[]; documents: Card[]
  cashRows: { label: string; reference: string; amount: number; row: string }[]
  findings: { id: string; label: string; reference: string }[]
  it?: { recovery: { id: number; label: string }[]; causes: { id: string; label: string }[] }
}
export type State = {
  game?: Game; teacherName?: string
  mode: Mode; phase: Phase; round: number; deadline: number; frozen: number; sealed: boolean
  winner: number | null; resultReason: string; exchangeOpen: boolean
  teamIndex: number | null; board: Pick<Board, 'label' | 'slot'> | null
  teams: Team[]; boards?: Board[]; caseFile: CaseFile | null
  progress: { matches: Record<string, string>; sorting: Record<string, string>; entries: Record<string, number>; evidence: string[]; challenged: Record<string, string> } | null
  duty: string[] | null; inbox: Clue[]
  outbound: { to: number; card: Card; sent: boolean }[]
  decoyChoices: { to: number; cards: Card[] }[]
  solutionSets: { name: string; entries: Record<string, number>; genuine: Card[]; decoys: Card[]; repair?: string[]; explanation?: string }[]
  messages: { team: number | null; text: string; at: number }[]
  chat?: ChatMessage[]
}
export type Snapshot = { revision: number; serverNow: number; state?: State; unchanged?: boolean }
export type GameAction = (action: string, args?: Record<string, unknown>) => Promise<boolean>

const localHost = ['localhost', '127.0.0.1'].includes(location.hostname)
const endpoint = localHost && import.meta.env.VITE_GAME_API
  ? import.meta.env.VITE_GAME_API
  : 'https://pcsuuwbeztudktpkcatv.supabase.co/functions/v1/game'

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export async function request<T>(data: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const timer = AbortSignal.timeout(9_000)
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timer]) : timer,
    body: JSON.stringify(data),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(result.error ?? 'The game service is unavailable. Try again.', response.status)
  return result as T
}

export function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : 'Could not connect to the game service. Try again.'
}

export const pounds = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
export const money = (amount: number) => pounds.format(amount / 100)

export function parsePounds(input: string) {
  const value = input.trim()
  if (!/^-?\d{1,7}(\.\d{1,2})?$/.test(value)) return null
  const pennies = Math.round(Number(value) * 100)
  return Math.abs(pennies) <= 100_000_000 ? pennies : null
}

export const boardLink = (roomId: string) => location.origin + location.pathname + '#/room/' + roomId
export const phaseLabel: Record<Phase, string> = { lobby: 'Lobby', playing: 'In play', paused: 'Paused', tiebreak: 'Tie-break', finished: 'Finished' }
export const slotLabel: Record<Slot, string> = { combined: 'All activities', evidence: 'Evidence desk', accounts: 'Accounts desk' }
