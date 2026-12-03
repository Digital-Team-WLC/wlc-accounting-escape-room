import { useState, type FormEvent } from 'react'
import { memberRoles, roleLabel, type Game, type GameAction, type MemberRole, type Team } from './api'

type DraftMember = { key: string; id?: string; name: string; role: MemberRole | null }

export function TeamRosters({ teams, game, act, disabled }: { teams: Team[]; game?: Game; act: GameAction; disabled: boolean }) {
  return <section className="panel">
    <h2>Teams and individual progress</h2>
    <p>Use first names or initials. Players choose their name on their own board before taking a turn. Times show elapsed play time with pauses excluded.</p>
    <div className="teams">{teams.map((team, index) =>
      <TeamRoster key={index} team={team} game={game} index={index} act={act} disabled={disabled} />
    )}</div>
  </section>
}

function TeamRoster({ team, game, index, act, disabled }: { team: Team; game?: Game; index: number; act: GameAction; disabled: boolean }) {
  const [editing, setEditing] = useState(false)
  const roster = team.roster ?? []
  const activeCount = roster.filter(member => !member.archived).length
  return <article className="team-card">
    <div className="section-heading roster-heading">
      <div><h3>{team.name}</h3><p>{activeCount} {activeCount === 1 ? 'member' : 'members'} · {team.points}/3 team checkpoints</p></div>
      <button aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit team and members'}</button>
    </div>
    {editing && <RosterEditor team={team} game={game} index={index} act={act} disabled={disabled} onSaved={() => setEditing(false)} />}
    {roster.length > 0 && <div className="table-scroll"><table className="contribution-table">
      <caption className="sr-only">{team.name} individual progress</caption>
      <thead><tr><th scope="col">Member</th><th scope="col">Role</th><th scope="col">Actions</th><th scope="col">Checkpoints</th><th scope="col">First action</th><th scope="col">Last action</th><th scope="col">Latest contribution</th></tr></thead>
      <tbody>{roster.map(({ id, name, role, archived, contribution }) => <tr key={id}>
        <th scope="row">{name}{archived && <small>Removed</small>}</th>
        <td>{role ? roleLabel(role, game) : 'Any role'}</td><td>{contribution?.actions ?? 0}</td><td>{contribution?.checkpoints ?? 0}</td>
        <td>{elapsedTime(contribution?.firstMs)}</td><td>{elapsedTime(contribution?.lastMs)}</td>
        <td>{contribution?.lastAction ?? 'Waiting for a recorded action'}</td>
      </tr>)}</tbody>
    </table></div>}
  </article>
}

function RosterEditor({ team, game, index, act, disabled, onSaved }: {
  team: Team; game?: Game; index: number; act: GameAction; disabled: boolean; onSaved: () => void
}) {
  const [name, setName] = useState(team.name)
  const [version] = useState(team.rosterVersion ?? 0)
  const [members, setMembers] = useState<DraftMember[]>(() => (team.roster ?? [])
    .filter(member => !member.archived)
    .map(member => ({ key: member.id, id: member.id, name: member.name, role: member.role })))
  const update = (key: string, changes: Partial<DraftMember>) =>
    setMembers(current => current.map(member => member.key === key ? { ...member, ...changes } : member))
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (await act('setRoster', { team: index, name, version, members: members.map(({ id, name, role }) => ({ id, name, role })) })) onSaved()
  }
  return <form className="roster-editor" onSubmit={event => void save(event)}>
    <label>Team name<input value={name} onChange={event => setName(event.target.value)} required maxLength={40} disabled={disabled} /></label>
    {members.map((member, i) => <div className="roster-row" key={member.key}>
      <label>Member {i + 1}<input value={member.name} onChange={event => update(member.key, { name: event.target.value })}
        required maxLength={40} autoComplete="off" disabled={disabled} /></label>
      <label>Role for member {i + 1}<select value={member.role ?? ''} onChange={event => update(member.key, { role: (event.target.value || null) as MemberRole | null })} disabled={disabled}>
        <option value="">Any role</option>{memberRoles.map(role => <option key={role} value={role}>{roleLabel(role, game)}</option>)}
      </select></label>
      <button type="button" disabled={disabled} aria-label={'Remove member ' + (member.name || i + 1)}
        onClick={() => setMembers(current => current.filter(item => item.key !== member.key))}>Remove</button>
    </div>)}
    <div className="button-row">
      <button type="button" disabled={disabled || members.length >= 40}
        onClick={() => setMembers(current => [...current, { key: crypto.randomUUID(), name: '', role: null }])}>Add member</button>
      <button className="primary" disabled={disabled}>Save team</button>
    </div>
  </form>
}

function elapsedTime(ms?: number | null) {
  if (ms == null) return '—'
  const seconds = Math.floor(ms / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
