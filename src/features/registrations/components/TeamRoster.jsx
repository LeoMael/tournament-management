import { useEffect, useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'
import { useToast } from '../../../app/context/ToastContext'
import { ErrorBox, Spinner } from '../../../shared/components/ui'
import { cleanNickname, newPlayerId, nextRosterSlot } from '../lib/teamRosterAdd'

export default function TeamRoster({ registration, players, canEdit, busy, onBusyChange, onPlayersChange, onChanged }) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [drafts, setDrafts] = useState({})
  const [error, setError] = useState('')
  const hasServer = players?.some((p) => p.server_id)
  const editable = canEdit && registration.registration_origin !== 'individual'
  const editMode = editing && editable
  // Cupos del juego (titulares + suplentes) para saber si se puede agregar a alguien.
  const [format, setFormat] = useState(null)
  const [adding, setAdding] = useState(false)
  const [newNickname, setNewNickname] = useState('')
  useEffect(() => {
    if (!editable) return undefined
    let active = true
    supabase.from('games').select('starters, substitutes').eq('key', registration.game_key).maybeSingle()
      .then(({ data }) => { if (active && data) setFormat(data) })
    return () => { active = false }
  }, [editable, registration.game_key])
  const freeSlot = format && players ? nextRosterSlot(players, format.starters, format.substitutes) : null
  const newIsSubstitute = freeSlot !== null && freeSlot > Number(format?.starters)

  const addPlayer = async () => {
    if (!editable || busy || freeSlot === null) return
    const nickname = cleanNickname(newNickname)
    if ([...nickname].length < 1 || [...nickname].length > 50) {
      setError('El nickname debe tener de 1 a 50 caracteres. Conserva los símbolos del juego.')
      return
    }
    onBusyChange(true); setError('')
    try {
      const { data, error: problem } = await supabase.from('players').insert({
        registration_id: registration.id, game_key: registration.game_key, slot: freeSlot,
        is_substitute: newIsSubstitute, nickname, game_player_id: newPlayerId(players, freeSlot),
      }).select('*').single()
      if (problem) throw new Error(problem.code === '23505' ? 'Ese lugar del roster acaba de ocuparse. Cierra y vuelve a abrir el equipo.' : problem.message)
      onPlayersChange([...players, data].sort((a, b) => a.slot - b.slot))
      setAdding(false); setNewNickname('')
      toast.success(`${data.is_substitute ? 'Suplente' : 'Integrante'} agregado.`)
      onChanged()
    } catch (problem) { setError(problem.message) }
    finally { onBusyChange(false) }
  }

  const save = async (player) => {
    if (!editable || busy) return
    const nickname = (drafts[player.id] ?? player.nickname).trim()
    if ([...nickname].length < 1 || [...nickname].length > 50) {
      setError('El nickname debe tener de 1 a 50 caracteres. Conserva los símbolos del juego.')
      return
    }
    if (nickname === player.nickname) return
    onBusyChange(true); setError('')
    try {
      // Solo cambia el nickname del integrante observado. El nombre anterior
      // evita sobrescribir correcciones concurrentes de otro administrador.
      const { data, error: problem } = await supabase.from('players')
        .update({ nickname }).eq('id', player.id).eq('registration_id', registration.id)
        .eq('game_key', registration.game_key).eq('nickname', player.nickname)
        .select('id,nickname').maybeSingle()
      if (problem) throw new Error(problem.message)
      if (!data) throw new Error('El integrante cambió o ya no está disponible. Cierra y vuelve a abrir el equipo antes de corregirlo.')
      onPlayersChange(players.map((p) => p.id === data.id ? { ...p, nickname: data.nickname } : p))
      setDrafts((old) => ({ ...old, [data.id]: data.nickname }))
      toast.success('Nickname actualizado.')
      onChanged()
    } catch (problem) { setError(problem.message) }
    finally { onBusyChange(false) }
  }

  return <div className="team-roster">
    <div className="row-actions" style={{ marginBottom: '.5rem' }}>
      <h3 style={{ fontSize: '.9rem', margin: 0 }}>Roster</h3>
      {editable && players?.length > 0 && <button type="button" className="btn btn--sm" disabled={busy} onClick={() => {
        setEditing(!editing); setDrafts({}); setError('')
      }}>{editing ? 'Terminar edición' : 'Editar nicknames'}</button>}
      {editable && freeSlot !== null && !adding && <button type="button" className="btn btn--sm" disabled={busy} onClick={() => {
        setAdding(true); setNewNickname(''); setError('')
      }}>{newIsSubstitute ? 'Agregar suplente' : 'Agregar integrante'}</button>}
    </div>
    {adding && editable && freeSlot !== null && <form className="row-actions" style={{ marginBottom: '.5rem' }} onSubmit={(event) => { event.preventDefault(); void addPlayer() }}>
      <input aria-label="Nickname del nuevo integrante" placeholder="Nickname exacto del juego" value={newNickname} maxLength={100} disabled={busy} autoFocus onChange={(event) => setNewNickname(event.target.value)} />
      <button className="btn btn--sm btn--primary" type="submit" disabled={busy || !cleanNickname(newNickname)}>Guardar</button>
      <button className="btn btn--sm" type="button" disabled={busy} onClick={() => { setAdding(false); setNewNickname(''); setError('') }}>Cancelar</button>
      <small className="hint">Se agregará como {newIsSubstitute ? 'Suplente' : 'Titular'} en el lugar {freeSlot}. El ID se genera solo, como en la inscripción.</small>
    </form>}
    {editMode && <p className="hint">Escribe el nickname exacto del juego y guarda cada jugador. Los cambios sin guardar se descartan al terminar.</p>}
    <ErrorBox error={error} />
    {!players ? <Spinner /> : <div className="table-wrap"><table>
      <thead><tr><th>#</th><th>Rol</th><th>Nickname</th><th>ID</th>{hasServer && <th>Server</th>}</tr></thead>
      <tbody>{players.map((p) => <tr key={p.id}>
        <td data-label="Slot">{p.slot}</td><td>{p.is_substitute ? 'Suplente' : p.slot === 1 ? 'Capitán' : 'Titular'}</td>
        <td>{editMode ? <form className="row-actions" onSubmit={(event) => { event.preventDefault(); void save(p) }}>
          <input aria-label={`Nickname del integrante ${p.slot}`} value={drafts[p.id] ?? p.nickname} maxLength={100} disabled={busy} onChange={(event) => setDrafts((old) => ({ ...old, [p.id]: event.target.value }))} />
          <button className="btn btn--sm" type="submit" disabled={busy || (drafts[p.id] ?? p.nickname).trim() === p.nickname} aria-label={`Guardar nickname del integrante ${p.slot}`}>Guardar</button>
        </form> : p.nickname}</td>
        <td data-label="ID">{p.game_player_id}</td>{hasServer && <td data-label="Server">{p.server_id}</td>}
      </tr>)}</tbody>
    </table></div>}
  </div>
}
