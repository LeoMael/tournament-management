import { useState } from 'react'
import { Modal } from '../../../shared/components/ui'
import SquadRoomAccess from './SquadRoomAccess'
import { resolveSlots } from '../lib/bracket'
import { brRoomLabel, roomOfStage, roomState, STATE_LABEL } from '../lib/rooms'

export default function FfSquadAccessModal({ stage, matches, teams, results, onClose }) {
  const ordered = [...matches].sort((a, b) => a.round - b.round)
  const [room, setRoom] = useState(1)
  const [matchId, setMatchId] = useState(() => ordered[0]?.id ?? '')
  const [editing, setEditing] = useState({ dirty: false, saving: false })
  const match = ordered.find((row) => row.id === matchId) ?? ordered[0]
  const roomOf = roomOfStage(stage)
  const slots = resolveSlots(teams, roomOf, stage.config?.slot_of)
  const inRoom = teams.filter((team) => roomOf(team.id) === room)
  const info = match ? roomState(stage, match.id, room, results, teams) : null
  const proceed = (action) => {
    if (editing.saving) return
    if (editing.dirty && !window.confirm('Hay cambios de ID o contraseña sin guardar. ¿Descartarlos y continuar?')) return
    setEditing({ dirty: false, saving: false })
    action()
  }

  return <Modal title={`Accesos de sala · ${stage.name}`} onClose={() => proceed(onClose)} wide>
    <FfSquadAccessSelectors stage={stage} matches={ordered} room={room} matchId={match?.id} saving={editing.saving}
      onRoom={(value) => { if (value !== room) proceed(() => setRoom(value)) }}
      onMatch={(value) => { if (value !== match?.id) proceed(() => setMatchId(value)) }} />
    {match ? <>
      <p className="hint"><strong>{brRoomLabel(stage, room)} · Partida {match.round}</strong> · {STATE_LABEL[info.state]} · {inRoom.length} equipos</p>
      <SquadRoomAccess key={`${stage.id}-${match.id}-${room}`} stage={stage} match={match} room={room} teams={inRoom} slots={slots}
        closed={info.state === 'done' || match.status === 'completed'} busy={false} expanded onEditing={setEditing} />
    </> : <p className="empty">Esta fase todavía no tiene partidas.</p>}
  </Modal>
}

export function FfSquadAccessSelectors({ stage, matches, room, matchId, saving, onRoom, onMatch }) {
  const rooms = Number(stage.config?.rooms) || 1
  return <div className="ff-access-selectors">
    <div className="seg" role="group" aria-label="Grupo para enviar acceso">
      {Array.from({ length: rooms }, (_, i) => i + 1).map((value) => <button key={value} type="button" className={`seg-btn ${room === value ? 'seg-btn--on' : ''}`}
        aria-pressed={room === value} disabled={saving} onClick={() => onRoom(value)}>{brRoomLabel(stage, value)}</button>)}
    </div>
    <div className="seg" role="group" aria-label="Partida para enviar acceso">
      {matches.map((match) => <button key={match.id} type="button" className={`seg-btn ${matchId === match.id ? 'seg-btn--on' : ''}`}
        aria-pressed={matchId === match.id} disabled={saving} onClick={() => onMatch(match.id)}>Partida {match.round}</button>)}
    </div>
    <p className="hint">El acceso se guarda por grupo y partida. Elige el destino antes de escribir el ID y la contraseña.</p>
  </div>
}
