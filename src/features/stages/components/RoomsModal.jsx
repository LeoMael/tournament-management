import { useState } from 'react'
import { Modal } from '../../../shared/components/ui'
import { ROOM_SIZE, distributeRooms, resolveSlots, roomsNeeded } from '../lib/bracket'
import { GROUP_NAME_MAX, defaultGroupLabel, groupLabel } from '../lib/rooms'

const MAX_ROOMS = 12

function buildInitialAssign(teams, initialRooms, minRooms, roomOf) {
  const totalRooms = Math.max(initialRooms, minRooms)
  if (initialRooms <= 1 && totalRooms > 1) {
    return distributeRooms(teams.map((t) => t.id), totalRooms)
  }

  const result = {}
  const roomCounts = Array.from({ length: totalRooms + 1 }, () => 0)
  const unassigned = []

  teams.forEach((t) => {
    const saved = roomOf?.[t.id]
    if (saved && saved >= 1 && saved <= totalRooms) {
      result[t.id] = saved
      roomCounts[saved]++
    } else {
      unassigned.push(t)
    }
  })

  // Distribuir equipos nuevos o sin sala en las salas que tienen espacio (< 12)
  // priorizando las que tienen menos equipos para mantener el equilibrio
  unassigned.forEach((t) => {
    let bestRoom = 1
    let minCount = Infinity
    for (let r = 1; r <= totalRooms; r++) {
      if (roomCounts[r] < ROOM_SIZE && roomCounts[r] < minCount) {
        minCount = roomCounts[r]
        bestRoom = r
      }
    }
    result[t.id] = bestRoom
    roomCounts[bestRoom]++
  })

  return result
}

// Salas de una fase Battle Royale. Cada sala es una competencia aparte: sus equipos juegan entre sí
// y tienen su propia tabla (y sus propios clasificados). Máximo 12 equipos por sala.
export default function RoomsModal({ teams, rooms: initialRooms, roomOf, slotOf, roomNames, hasResults, busy, onClose, onSave }) {
  const minRooms = roomsNeeded(teams.length)
  const [rooms, setRooms] = useState(Math.max(initialRooms, minRooms))
  const [assign, setAssign] = useState(() => buildInitialAssign(teams, initialRooms, minRooms, roomOf))
  // Nombre propio de cada grupo; vacío = nombre automático (Grupo A, B… o General).
  const [names, setNames] = useState(() => ({ ...(roomNames || {}) }))

  // Número fijo de cada equipo en su sala: se conserva si no cambia de sala y se puede editar.
  const [slots, setSlots] = useState(() => resolveSlots(teams, (id) => assign[id], slotOf))
  const list = Array.from({ length: rooms }, (_, i) => i + 1)
  const reslot = (nextAssign, keep) => setSlots(resolveSlots(teams, (id) => nextAssign[id], keep))
  const inRoom = (room) => teams.filter((t) => assign[t.id] === room)
  const overfull = list.filter((r) => inRoom(r).length > ROOM_SIZE)
  const dupSlot = (room, id) => !slots[id] || inRoom(room).some((o) => o.id !== id && slots[o.id] === slots[id])
  const hasDup = list.some((r) => inRoom(r).some((t) => dupSlot(r, t.id)))
  const label = (r) => groupLabel(r, rooms, names)
  const cleanNames = () => Object.fromEntries(list.map((r) => [String(r), (names[r] || '').trim().slice(0, GROUP_NAME_MAX)]).filter(([, name]) => name))

  const changeRooms = (value) => {
    const n = Math.max(minRooms, Math.min(MAX_ROOMS, value))
    if (n === rooms) return
    setRooms(n)
    // Al pasar de 1 sala a varias se reparten solos; si no, solo se acomodan los de salas que ya no existen.
    const next = rooms === 1 ? distributeRooms(teams.map((t) => t.id), n) : Object.fromEntries(teams.map((t) => [t.id, Math.min(assign[t.id], n)]))
    setAssign(next)
    reslot(next, rooms === 1 ? {} : slots)
  }
  const draw = () => {
    if (hasResults && !window.confirm('Sortear vuelve a repartir los equipos entre los grupos: las tablas de cada grupo cambiarán. ¿Continuar?')) return
    const next = distributeRooms(teams.map((t) => t.id), rooms)
    setAssign(next)
    reslot(next, {})
  }

  const saveBtn = (
    <button className="btn btn--primary" type="button" disabled={busy || overfull.length > 0 || hasDup}
      onClick={() => onSave(rooms, rooms > 1 ? assign : {}, slots, cleanNames())}>
      {busy ? 'Guardando…' : 'Guardar grupos'}
    </button>
  )

  return (
    <Modal title="Grupos de la fase" onClose={onClose} actions={saveBtn} wide>
      <p className="hint">Cada grupo juega por separado y tiene su propia tabla. Máximo {ROOM_SIZE} equipos por grupo. El slot de cada equipo es fijo y no depende de su posición en la tabla. Puedes cambiar el nombre de cada grupo; si lo dejas vacío se usa el nombre automático.</p>
      <div className="room-bar">
        <span className="room-bar-label">Grupos</span>
        <span className="lb-kills" role="group" aria-label="Cantidad de grupos">
          <button type="button" aria-label="Menos grupos" disabled={rooms <= minRooms} onClick={() => changeRooms(rooms - 1)}>−</button>
          <output>{rooms}</output>
          <button type="button" aria-label="Más grupos" disabled={rooms >= MAX_ROOMS} onClick={() => changeRooms(rooms + 1)}>+</button>
        </span>
        {rooms > 1 && <button className="btn btn--sm" type="button" onClick={draw}>Sortear equipos</button>}
        <button className="btn btn--sm btn--ghost" type="button" onClick={() => setSlots(resolveSlots(teams, (id) => assign[id], slots))}>Recorrer slots</button>
        {minRooms > 1 && <span className="hint">{teams.length} equipos: mínimo {minRooms} grupos.</span>}
      </div>
      {overfull.length > 0 && <p className="pv-caption pv-caption--warn">{overfull.map(label).join(', ')} tiene más de {ROOM_SIZE} equipos. Mueve equipos a otro grupo para guardar.</p>}
      {hasResults && <p className="pv-caption pv-caption--warn">Ya hay resultados cargados: al mover un equipo de grupo, sus puntos pasan a la tabla de su nuevo grupo.</p>}
      <div className="room-grid">
        {list.map((r) => (
          <div className="room-col" key={r}>
            <input className="room-name" type="text" maxLength={GROUP_NAME_MAX} value={names[r] ?? ''} placeholder={defaultGroupLabel(r, rooms)}
              aria-label={`Nombre de ${defaultGroupLabel(r, rooms)}`} title="Nombre del grupo (vacío = automático)"
              onChange={(e) => setNames({ ...names, [r]: e.target.value })} />
            <h4 className={inRoom(r).length > ROOM_SIZE ? 'room-over' : undefined}>{inRoom(r).length} {inRoom(r).length === 1 ? 'equipo' : 'equipos'}</h4>
            {inRoom(r).map((t) => (
              <label className="room-team" key={t.id}>
                <span>{t.team_name}</span>
                <input className={`room-slot ${dupSlot(r, t.id) ? 'room-slot--dup' : ''}`} type="number" min="1" max={ROOM_SIZE} aria-label={`Slot de ${t.team_name}`} title="Slot fijo del equipo en la sala del juego"
                  value={slots[t.id] ?? ''} onChange={(e) => {
                    const raw = e.target.value
                    const val = raw === '' ? '' : Math.max(1, Math.min(ROOM_SIZE, Number(raw) || 1))
                    setSlots({ ...slots, [t.id]: val })
                  }} />
                <select value={assign[t.id]} aria-label={`Grupo de ${t.team_name}`} onChange={(e) => { const next = { ...assign, [t.id]: Number(e.target.value) }; setAssign(next); const keep = { ...slots }; delete keep[t.id]; reslot(next, keep) }}>
                  {list.map((n) => <option key={n} value={n}>{label(n)}</option>)}
                </select>
              </label>
            ))}
          </div>
        ))}
      </div>
      {hasDup && <p className="pv-caption pv-caption--warn">Hay slots repetidos en un grupo (en rojo). Cada equipo necesita su propio slot.</p>}
    </Modal>
  )
}
