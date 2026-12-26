import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'
import { useToast } from '../../../app/context/ToastContext'
import { dateTime } from '../../../shared/lib/format'
import { brRoomLabel } from '../lib/rooms'
import { compareMatches, isThirdPlace } from '../lib/bracket'
import { ErrorBox } from '../../../shared/components/ui'

export default function AssignmentScheduleLinks({ stage, matches, teamName }) {
  const toast = useToast()
  const [snapshot, setSnapshot] = useState(null), [drafts, setDrafts] = useState({})
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const ff = stage.game_key === 'ff' && stage.type === 'battle_royale'
  const compatible = ff || stage.game_key === 'mlbb'
  const load = useCallback(async () => {
    if (!compatible) return
    const [links, events] = await Promise.all([
      supabase.from('team_assignment_links').select('*').eq('stage_id', stage.id).eq('edition_id', stage.edition_id),
      supabase.from('schedule_events').select('id,title,starts_at,game_key').eq('edition_id', stage.edition_id).order('starts_at'),
    ])
    if (links.error || events.error) {
      setSnapshot(null); setError('No se pudieron cargar los vínculos. Comprueba la conexión y aplica la migración 039.'); return
    }
    setSnapshot({ links: links.data, events: events.data.filter((e) => !e.game_key || e.game_key === stage.game_key) }); setError('')
  }, [compatible, stage.id, stage.edition_id, stage.game_key])
  useEffect(() => { void load() }, [load])
  if (!compatible) return null
  const scopes = ff
    ? Array.from({ length: Number(stage.config?.rooms) || 1 }, (_, i) => ({ key: `room-${i + 1}`, room: i + 1, match: null, label: brRoomLabel(stage, i + 1) }))
    : matches.filter((m) => m.team_a && m.team_b && m.status !== 'completed').sort(compareMatches)
      .map((m) => ({ key: m.id, match: m.id, room: null, label: `${isThirdPlace(m) ? '3.º puesto · ' : ''}${teamName(m.team_a)} vs ${teamName(m.team_b)}` }))
  const save = async (scope, link) => {
    setBusy(true); setError('')
    try {
      const { error: problem } = await supabase.rpc('save_team_assignment_link', {
        p_edition_id: stage.edition_id, p_stage_id: stage.id, p_room_no: scope.room, p_match_id: scope.match,
        p_event_id: (drafts[scope.key] ?? link?.event_id) || null, p_expected_version: link?.version ?? null,
      })
      if (problem) throw new Error(problem.message)
      setDrafts((previous) => { const next = { ...previous }; delete next[scope.key]; return next })
      await load(); toast.success('Vínculo con el cronograma guardado.')
    } catch (problem) { setError(problem.message); setSnapshot(null) }
    finally { setBusy(false) }
  }
  return <details className="card" style={{ marginBottom: 16 }}>
    <summary>Vincular {ff ? 'grupos' : 'bloques'} al cronograma</summary>
    <p className="hint">Elige el evento que identifica cada {ff ? 'sala/grupo' : 'cruce y bloque'}. El aviso usará su título y fecha.{!ff && ' Si el enfrentamiento tiene horario propio, tendrá prioridad.'} No cambia horarios, resultados ni accesos.</p>
    <ErrorBox error={error} />
    {!snapshot ? <button className="btn btn--sm" type="button" onClick={load} disabled={busy}>Cargar vínculos</button> : scopes.map((scope) => {
      const link = snapshot.links.find((l) => ff ? l.room_no === scope.room : l.match_id === scope.match)
      const value = drafts[scope.key] ?? link?.event_id ?? ''
      return <div className="filter-bar" key={scope.key}>
        <label className="field" style={{ flex: 1, minWidth: 220 }}><span>{scope.label}</span>
          <select aria-label={`Evento para ${scope.label}`} disabled={busy} value={value} onChange={(e) => setDrafts((old) => ({ ...old, [scope.key]: e.target.value }))}>
            <option value="">Sin vínculo</option>
            {snapshot.events.map((event) => <option key={event.id} value={event.id}>{event.title} · {dateTime(event.starts_at)}</option>)}
          </select>
        </label>
        <button className="btn btn--sm" type="button" disabled={busy || value === (link?.event_id ?? '')} onClick={() => save(scope, link)}>Guardar vínculo</button>
      </div>
    })}
    {snapshot && !snapshot.events.length && <p className="hint">Primero crea un evento de este juego en Cronograma.</p>}
    {!scopes.length && <p className="hint">Primero define los enfrentamientos con ambos equipos.</p>}
  </details>
}
