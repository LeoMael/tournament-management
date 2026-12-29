import { brRoomLabel, lobbyState, roomState, STATE_LABEL } from '../lib/rooms'
import { shortDateTime } from '../../../shared/lib/format'
import { brRounds } from '../../standings/lib/standings'

export default function BrGroupNavigation({ stage, matches, results, teams, view, onSelect, busy, onAddLobby, onDeleteLobby }) {
  const rooms = Number(stage.config?.rooms) || 1
  const roomList = Array.from({ length: rooms }, (_, i) => i + 1)
  const ordered = [...matches].sort((a, b) => a.round - b.round)
  // En un torneo directo se pueden agregar partidas después de crearlo.
  const limit = stage.config?.br_tiebreak_mode === 'direct' ? 20 : brRounds(stage)
  const removable = ordered.filter((match) => lobbyState(stage, match.id, results, teams) === 'idle')
  const selected = (kind, room, matchId) => view.kind === kind && view.room === room && (kind === 'table' || view.matchId === matchId)

  return <nav className="card tree" aria-label="Grupos y partidas">
    <div className="tree-title">Partidas
      <button className="btn btn--sm" type="button" disabled={busy || matches.length >= limit} onClick={onAddLobby}>+ Agregar</button>
    </div>
    {roomList.map((room) => {
      const label = brRoomLabel(stage, room)
      return <section className="tree-group br-group-nav" key={room} aria-label={label}>
        <h3 className="br-group-nav-title">{label}</h3>
        <button type="button" className={`tree-leaf ${selected('table', room) ? 'tree-leaf--on' : ''}`} aria-current={selected('table', room) ? 'true' : undefined}
          aria-label={`${label} · Tabla acumulada`} onClick={() => onSelect({ kind: 'table', room })}>Tabla acumulada</button>
        {ordered.map((match) => {
          const info = roomState(stage, match.id, room, results, teams)
          const active = selected('match', room, match.id)
          return <button key={match.id} type="button" className={`tree-leaf br-group-match ${active ? 'tree-leaf--on' : ''}`}
            aria-label={`${label} · Partida ${match.round}`} aria-current={active ? 'true' : undefined}
            title={match.scheduled_at ? shortDateTime(match.scheduled_at) : undefined}
            onClick={() => onSelect({ kind: 'match', room, matchId: match.id })}>
            <span className="tree-leaf-name"><i className={`state-dot state-dot--${info.state}`} />Partida {match.round}</span>
            <small>{STATE_LABEL[info.state]} · {info.placed}/{info.total}</small>
          </button>
        })}
        {matches.length === 0 && <p className="hint">Sin partidas. Agrega la primera.</p>}
      </section>
    })}
    {removable.length > 0 && <details className="br-manage-matches">
      <summary>Administrar partidas</summary>
      <p className="hint">{rooms > 1 ? 'Eliminar una partida la quita de todos los grupos.' : 'Solo se pueden eliminar partidas pendientes.'}</p>
      {removable.map((match) => <div className="tree-row" key={match.id}>
        <span>Partida {match.round}</span>
        <button type="button" className="lobby-del" aria-label={`Eliminar partida ${match.round}`} title="Eliminar (solo pendientes)" disabled={busy} onClick={() => onDeleteLobby(match)}>×</button>
      </div>)}
    </details>}
  </nav>
}
