import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../shared/lib/supabaseClient'
import { useToast } from '../../app/context/ToastContext'
import { ErrorBox, Modal, PageHeader, Spinner } from '../../shared/components/ui'
import StagePreview from './components/StagePreview'
import MatchCard from './components/MatchCard'
import BracketView from './components/BracketView'
import LobbyModal from './components/LobbyModal'
import RoomsModal from './components/RoomsModal'
import PointsEditor from './components/PointsEditor'
import RoomSizesEditor from './components/RoomSizesEditor'
import PointsModal from './components/PointsModal'
import BrStageBody from './components/BrStageBody'
import AssignmentScheduleLinks from './components/AssignmentScheduleLinks'
import MlbbMatchAccess from './components/MlbbMatchAccess'
import MlbbMatchNoticeModal from './components/MlbbMatchNoticeModal'
import FfSquadAccessModal from './components/FfSquadAccessModal'
import { lobbyState } from './lib/rooms'
import { GAME_LABEL, dateTime, toLocalInput } from '../../shared/lib/format'
import { generateStage } from './lib/generateStage'
import RoundFormat from './components/RoundFormat'
import ContinueStageModal from './components/ContinueStageModal'
import SlotCard from './components/SlotCard'
import ContinueBrModal from './components/ContinueBrModal'
import ChampionModal from './components/ChampionModal'
import { battleRoyaleTotals, brRounds } from '../standings/lib/standings'
import { useRoundBo } from './lib/useRoundBo'
import { useScoringReference } from './lib/useScoringReference'
import ScoringComparison from './components/ScoringComparison'
import { formatLabel, rulesFormat } from '../content/lib/prepareRules'
import {
  DEFAULT_PLACEMENT_POINTS, draftBracket, groupStandings, hasPlayableSemis, isBye, isDead, isPassThrough, isThirdPlace, loserOf, maxQualify, settleBracket, numberMatches, pendingLabel, passThroughLabel,
  brPoints, distributeBySizes, equalSizes, resolveSlots, previewStage, qualifyText, roomsNeeded, roundName, totalRounds,
} from './lib/bracket'

const STAGE_TYPES = {
  groups: 'Fase de grupos (round-robin)',
  single_elim: 'Llave de eliminación directa',
  battle_royale: 'Battle Royale (partidas por puntos)',
}
const TYPES_BY_GAME = { mlbb: ['groups', 'single_elim'], ff: ['battle_royale', 'groups'] }

// Cómo se juega el torneo de Free Fire: decide las partidas y el desempate de la fase que se crea.
// La Gran Final no se elige aquí: se crea con «Continuar fase» al terminar la clasificatoria.
const BR_MODES = [
  { key: 'direct', name: 'Torneo directo', text: 'Todos juegan juntos y ganan los que sumen más puntos. No hay final.', detail: 'Tú eliges cuántas partidas', rounds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], start: 2, tie: 'Booyahs, luego kills y luego la mejor posición en la última partida', example: 'Ej.: Torneo relámpago' },
  { key: 'qualifier', name: 'Clasificatoria y Gran Final', text: 'Primero la clasificatoria. Al terminar tocas «Continuar fase» y los mejores pasan a la final.', detail: '2 partidas y después 3 de la final', rounds: [2], tie: 'kills y luego la mejor posición en la última partida', example: 'Ej.: Clasificatoria' },
]

/* ------------------------------ Crear fase ------------------------------ */
function NewStageModal({ gameKey, teams, nextPosition, onClose, onCreated, scoringReference, rules }) {
  const toast = useToast()
  const types = TYPES_BY_GAME[gameKey]
  const [form, setForm] = useState({
    name: '', type: types[0], groups: 2, qualify_per_group: 2, best_of: 1, third_place: true, third_bo: 3, lobbies: gameKey === 'ff' ? rules?.rounds ?? 2 : 6, br_tiebreak_mode: rules?.mode ?? 'qualifier',
    placement: DEFAULT_PLACEMENT_POINTS.map(String), kill_points: '1', qualify_count: '',
  })
  // Equipos de cada sala (se reparten al azar con estos tamaños); con más de 12 equipos hacen falta varias salas.
  const [roomSizes, setRoomSizes] = useState(() => equalSizes(teams.length, roomsNeeded(teams.length)))
  const bracketPreview = form.type === 'single_elim' ? previewStage('single_elim', teams.length, { third_place: form.third_place }) : null
  const bracketRounds = bracketPreview?.rounds ?? 0
  const canThirdPlace = Boolean(bracketPreview?.canThirdPlace)
  const [roundBo, setRoundBo] = useRoundBo(bracketRounds)
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const mode = BR_MODES.find((item) => item.key === form.br_tiebreak_mode)
  const direct = gameKey === 'ff' && form.type === 'battle_royale' && form.br_tiebreak_mode === 'direct'

  const sameAsRules = !rules || form.br_tiebreak_mode === rules.mode && Number(form.lobbies) === rules.rounds

  const create = async (e) => {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) return toast.error('Ponle un nombre a la fase.')
    if (teams.length < 2) return toast.error('Necesitas al menos 2 equipos aprobados.')
    const ids = teams.map((t) => t.id)
    const bestOf = Number(form.best_of)
    let config = { best_of: bestOf, groups: Number(form.groups), lobbies: Number(form.lobbies) }
    if (form.type === 'groups') config = { ...config, qualify_per_group: Math.min(Number(form.qualify_per_group) || 1, maxQualify(ids.length, Number(form.groups))) }
    if (form.type === 'single_elim') {
      config = { ...config, best_of_by_round: roundBo }
      if (form.third_place && canThirdPlace) {
        config.third_place = true
        config.best_of_third_place = Number(form.third_bo) || roundBo.at(-1) || 3
      }
    }
    if (form.type === 'battle_royale') {
      if (gameKey === 'ff' && direct && !mode.rounds.includes(Number(form.lobbies))) return toast.error('Elige cuántas partidas tendrá el torneo directo.')
      if (gameKey === 'ff' && direct && roomSizes.length > 1) return toast.error('El torneo directo se juega en un solo grupo de hasta 12 equipos. Con más equipos usa clasificatoria y Gran Final.')
      if (gameKey === 'ff' && !direct && Number(form.lobbies) !== 2) return toast.error('La clasificatoria se juega a 2 partidas.')
      const pts = form.placement.map((v) => (v === '' ? NaN : Number(v)))
      if (pts.some((v) => !Number.isFinite(v) || v < 0)) return toast.error('Revisa los puntos por puesto: cada casilla debe tener un número.')
      if (!Number.isFinite(Number(form.kill_points)) || Number(form.kill_points) < 0) return toast.error('Puntos por kill inválidos.')
      config = { ...config, placement_points: pts, kill_points: Number(form.kill_points) }
      if (gameKey === 'ff') config.br_tiebreak_mode = form.br_tiebreak_mode
      if (roomSizes.reduce((a, b) => a + b, 0) !== ids.length) return toast.error('Los equipos de los grupos no suman el total de equipos.')
      if (roomSizes.length > 1) { config.rooms = roomSizes.length; config.room_of = distributeBySizes(ids, roomSizes) }
      config.slot_of = resolveSlots(teams, (id) => config.room_of?.[id] ?? 1, {})
      const q = Math.floor(Number(form.qualify_count))
      if (!direct && form.qualify_count !== '' && q >= 1) config.qualify_count = q
    }
    if (form.type === 'groups' && (form.groups < 1 || form.groups > Math.floor(ids.length / 2))) {
      return toast.error(`Cantidad de grupos inválida (1–${Math.floor(ids.length / 2)}).`)
    }
    setBusy(true)
    let stageId = null
    try {
      const { data: stage, error } = await supabase.from('stages').insert({
        edition_id: teams[0]?.edition_id, game_key: gameKey, name, type: form.type, position: nextPosition, config,
      }).select().single()
      if (error) throw new Error(error.message)
      stageId = stage.id

      await generateStage({ stageId, type: form.type, ids, config: stage.config })
      toast.success('Fase creada. Revísala y publícala cuando esté lista.')
      onCreated(stageId)
      onClose()
    } catch (err) {
      if (stageId) await supabase.from('stages').delete().eq('id', stageId)
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Nueva fase" onClose={onClose} wide={form.type === 'groups'} xwide={form.type === 'battle_royale' || form.type === 'single_elim'}>
      <form onSubmit={create} className="grid" style={{ gap: '.9rem' }}>
        <p className="hint">El sorteo es aleatorio entre los equipos aprobados de {GAME_LABEL[gameKey]}.</p>
        {form.type === 'battle_royale' && (
          <div className="br-modes" role="group" aria-label="¿Cómo se jugará?">
            <h3>¿Cómo se jugará?</h3>
            {BR_MODES.map(({ key, name, text, detail, rounds, start }) => (
              <button type="button" className="br-mode" key={key} aria-pressed={key === form.br_tiebreak_mode}
                onClick={() => setForm((old) => ({ ...old, br_tiebreak_mode: key, lobbies: start ?? rounds[0] }))}>
                <strong>{name}</strong><span>{text}</span><small>{detail}</small>
              </button>
            ))}
            <p className="hint">Si hay empate en puntos{direct ? '' : ' en la clasificatoria'}: {mode.tie}.</p>
            {rules && (sameAsRules
              ? <p className="hint">Es lo que dicen tus bases: <strong>{formatLabel(rules)}</strong>.</p>
              : <p className="pv-caption pv-caption--warn" role="alert">Tus bases dicen otra cosa: {formatLabel(rules)}. Si vas a jugar así, cámbialas antes en «Contenido del sitio», pestaña «Reglamento».</p>)}
          </div>
        )}
        <div className="form-row">
          <label className="field"><span>Nombre</span>
            <input value={form.name} maxLength={60} placeholder={form.type === 'battle_royale' ? mode.example : 'Ej.: Fase de grupos'} onChange={(e) => set('name', e.target.value)} />
          </label>
          <label className="field"><span>Tipo</span>
            <select value={form.type} onChange={(e) => set('type', e.target.value)}>
              {types.map((t) => <option key={t} value={t}>{STAGE_TYPES[t]}</option>)}
            </select>
          </label>
          {form.type === 'battle_royale' && (
            <label className="field"><span>N.º de partidas</span>
              <select value={form.lobbies} onChange={(e) => set('lobbies', Number(e.target.value))}>
                {mode.rounds.map((n) => <option key={n} value={n}>{n} {n === 1 ? 'partida' : 'partidas'}</option>)}
              </select>
            </label>
          )}
        </div>
        {form.type === 'groups' && (
          <div className="form-row">
            <label className="field"><span>N.º de grupos</span>
              <input type="number" min="1" value={form.groups} onChange={(e) => set('groups', e.target.value)} />
            </label>
            <label className="field"><span>Clasifican por grupo</span>
              <select value={Math.min(form.qualify_per_group, maxQualify(teams.length, form.groups))} onChange={(e) => set('qualify_per_group', Number(e.target.value))}>
                {Array.from({ length: maxQualify(teams.length, form.groups) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'El primero' : `Los ${n} primeros`}</option>)}
              </select>
            </label>
            <label className="field"><span>Formato de partida</span>
              <select value={form.best_of} onChange={(e) => set('best_of', e.target.value)}><option value="1">BO1</option><option value="3">BO3</option></select>
            </label>
          </div>
        )}
        {form.type === 'single_elim' && canThirdPlace && (
          <label className="check">
            <input type="checkbox" checked={form.third_place} onChange={(e) => set('third_place', e.target.checked)} />
            Incluir partido por el 3.º puesto (perdedores de semifinal)
          </label>
        )}
        {form.type === 'single_elim' && (
          <RoundFormat values={roundBo} onChange={setRoundBo}
            thirdBo={form.third_place && canThirdPlace ? form.third_bo : null}
            onThirdBo={form.third_place && canThirdPlace ? (v) => set('third_bo', v) : null} />
        )}
        {form.type === 'battle_royale' && (
          <div className="nf-cols">
            <div className="nf-col">
              <section className="nf-section">
                <h3>1 · Grupos y equipos por grupo</h3>
                <RoomSizesEditor total={teams.length} sizes={roomSizes} onChange={setRoomSizes} />
              </section>
            </div>
            <div className="nf-col">
              <section className="nf-section">
                <h3>2 · Puntos para esta fase</h3>
                <p className="hint">Calculan los resultados de la fase nueva. No cambian la tabla de las bases ni otras fases.</p>
                <PointsEditor placement={form.placement} kill={form.kill_points}
                  onPlacement={(i, v) => set('placement', form.placement.map((x, k) => (k === i ? v : x)))}
                  onKill={(v) => set('kill_points', v)}
                  onReset={() => setForm((f) => ({ ...f, placement: DEFAULT_PLACEMENT_POINTS.map(String), kill_points: '1' }))} />
                {gameKey === 'ff' && <ScoringComparison {...scoringReference} config={{ placement_points: form.placement, kill_points: form.kill_points }} />}
              </section>
            </div>
            <div className="nf-col">
              {direct ? <section className="nf-section">
                <h3>3 · Ganadores</h3>
                <p className="hint">{form.lobbies === 1 ? 'Se juega 1 partida' : `Se suman las ${form.lobbies} partidas`} y ganan los 3 primeros de la tabla. Al terminar, usa «Confirmar podio (Top 3)».</p>
              </section> : <section className="nf-section">
                <h3>3 · Clasificación (opcional)</h3>
                <label className="field"><span>{roomSizes.length > 1 ? 'Pasan por grupo' : 'Pasan a la siguiente fase'}</span>
                  <input type="number" min="1" max={Math.min(...roomSizes)} placeholder="Ej.: 6" value={form.qualify_count} onChange={(e) => set('qualify_count', e.target.value)} />
                </label>
                {Number(form.qualify_count) >= 1 && <p className="hint">Pasarán <b>{roomSizes.reduce((sum, size) => sum + Math.min(size, Number(form.qualify_count)), 0)}</b> equipos en total.</p>}
              </section>}
              <StagePreview type={form.type} total={teams.length} config={{ ...form }} roundBo={roundBo} roomSizes={roomSizes} />
            </div>
          </div>
        )}
        {form.type !== 'battle_royale' && (
          <StagePreview type={form.type} total={teams.length}
            config={{ ...form, third_place: form.third_place && canThirdPlace, qualify_per_group: Math.min(form.qualify_per_group, maxQualify(teams.length, form.groups)) }}
            roundBo={roundBo} thirdBo={form.type === 'single_elim' && form.third_place && canThirdPlace ? form.third_bo : null} />
        )}
        <button className="btn btn--primary" disabled={busy} type="submit">{busy ? 'Generando…' : 'Generar fase'}</button>
      </form>
    </Modal>
  )
}

/* ----------------------------- Fecha y hora ----------------------------- */
// La hora empieza vacía; el botón "Ahora" pone la fecha y hora actuales (redondeada a 5 min).
function nowLocalInput() {
  const d = new Date()
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0)
  return toLocalInput(d.toISOString())
}

function ScheduleModal({ match, title, onClose, onSaved }) {
  const toast = useToast()
  const [when, setWhen] = useState(match.scheduled_at ? toLocalInput(match.scheduled_at) : '')
  const [busy, setBusy] = useState(false)

  const save = async (value) => {
    setBusy(true)
    const { error } = await supabase.from('matches').update({ scheduled_at: value ? new Date(value).toISOString() : null }).eq('id', match.id)
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success(value ? 'Horario guardado.' : 'Horario quitado.')
    onSaved()
    onClose()
  }

  return (
    <Modal title={title} onClose={onClose}>
      <label className="field"><span>Fecha y hora</span>
        <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} autoFocus />
      </label>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
        <button className="btn btn--primary" disabled={busy || !when} onClick={() => save(when)} type="button">Guardar</button>
        <button className="btn" disabled={busy} onClick={() => setWhen(nowLocalInput())} type="button">Ahora</button>
        {match.scheduled_at && <button className="btn btn--ghost" disabled={busy} onClick={() => save(null)} type="button">Quitar hora</button>}
      </div>
    </Modal>
  )
}

/* ------------------------------ Vista de fase ------------------------------ */
function StageView({ stage, teamsById, nextPosition, onChanged, onDeleted, onContinued, scoringReference }) {
  const toast = useToast()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [openMatch, setOpenMatch] = useState(null)
  const [openRoom, setOpenRoom] = useState(1)
  const [schedulingMatch, setSchedulingMatch] = useState(null)
  const [accessMatchId, setAccessMatchId] = useState(null)
  const [noticeMatchId, setNoticeMatchId] = useState(null)
  const [showFfAccess, setShowFfAccess] = useState(false)
  const [busyMatch, setBusyMatch] = useState(null)
  const [drawing, setDrawing] = useState(false)
  const [continuing, setContinuing] = useState(false)
  const [continuingBr, setContinuingBr] = useState(false)
  const [choosingChampion, setChoosingChampion] = useState(false)
  const [editingRooms, setEditingRooms] = useState(false)
  const [editingPoints, setEditingPoints] = useState(false)
  const [draft, setDraft] = useState(null) // lugares de la ronda 1 mientras se editan los emparejamientos
  const [selSlot, setSelSlot] = useState(null)

  const load = useCallback(async () => {
    const [m, g, gt, mr] = await Promise.all([
      supabase.from('matches').select('*').eq('stage_id', stage.id).order('round').order('position'),
      supabase.from('groups').select('*').eq('stage_id', stage.id).order('name'),
      supabase.from('group_teams').select('group_id, registration_id'),
      supabase.from('match_results').select('*'),
    ])
    const err = m.error || g.error || gt.error || mr.error
    if (err) return setError(err.message)
    const matchIds = new Set(m.data.map((x) => x.id))
    const groupIds = new Set(g.data.map((x) => x.id))
    setData({
      matches: m.data, groups: g.data,
      groupTeams: gt.data.filter((x) => groupIds.has(x.group_id)),
      results: mr.data.filter((x) => matchIds.has(x.match_id)),
    })
  }, [stage.id])
  useEffect(() => { load() }, [load])

  const teamName = useCallback((id) => teamsById.get(id)?.team_name ?? '—', [teamsById])
  const allTeams = useMemo(() => {
    if (!data) return []
    if (stage.type === 'battle_royale') {
      const only = stage.config?.participants // fases creadas con "Continuar fase": solo los clasificados
      return [...teamsById.values()].filter((t) => t.game_key === stage.game_key && t.status === 'approved' && (!only || only.includes(t.id)))
    }
    return []
  }, [data, stage, teamsById])

  const togglePublish = async () => {
    const { error: err } = await supabase.from('stages').update({ published: !stage.published }).eq('id', stage.id)
    if (err) return toast.error(err.message)
    toast.success(stage.published ? 'Fase oculta del sitio.' : 'Fase publicada en el sitio.')
    onChanged()
  }
  const remove = async () => {
    if (!window.confirm(`¿Eliminar la fase "${stage.name}" con todos sus cruces y resultados?`)) return
    const { error: err } = await supabase.from('stages').delete().eq('id', stage.id)
    if (err) return toast.error(err.message)
    toast.success('Fase eliminada.')
    onDeleted()
  }
  const refresh = () => { load(); onChanged() }

  // Guarda en la base solo los cruces que cambiaron entre `before` y `after` (mismo orden).
  const persistBracket = async (before, after) => {
    const fields = ['team_a', 'team_b', 'status', 'winner_id', 'score_a', 'score_b']
    const writes = after
      .filter((m, i) => fields.some((f) => (m[f] ?? null) !== (before[i][f] ?? null)))
      .map((m) => supabase.from('matches').update(Object.fromEntries(fields.map((f) => [f, m[f] ?? null]))).eq('id', m.id))
    const failed = (await Promise.all(writes)).find((r) => r.error)
    if (failed) throw new Error(failed.error.message)
  }
  const played = (m) => m.score_a !== null && m.score_a !== undefined
  // ¿Algún cruce posterior de su camino ya tiene resultado? Entonces no se puede cambiar este.
  const downstreamPlayed = (match) => {
    if (isThirdPlace(match)) return false
    const total = totalRounds(data.matches)
    let position = match.position
    for (let round = match.round + 1; round <= total; round++) {
      position = Math.floor(position / 2)
      const next = data.matches.find((m) => m.round === round && m.position === position)
      if (next && played(next)) return true
    }
    if (match.round === total - 1 && (match.position === 0 || match.position === 1)) {
      const third = data.matches.find(isThirdPlace)
      if (third && played(third)) return true
    }
    return false
  }

  // Resultado de un cruce (un clic): guarda el marcador, avanza al ganador y resuelve los byes en cadena.
  const saveResult = async (match, sa, sb) => {
    const winner = sa > sb ? match.team_a : match.team_b
    if (stage.type !== 'single_elim') {
      setBusyMatch(match.id)
      const r = await supabase.from('matches').update({ score_a: sa, score_b: sb, winner_id: winner, status: 'completed' }).eq('id', match.id)
      setBusyMatch(null)
      if (r.error) return toast.error(r.error.message)
      return refresh()
    }
    if (downstreamPlayed(match)) return toast.error('Un cruce siguiente ya tiene resultado; deshazlo primero.')
    setBusyMatch(match.id)
    try {
      const next = data.matches.map((m) => (m.id === match.id ? { ...m, score_a: sa, score_b: sb, winner_id: winner, status: 'completed' } : m))
      await persistBracket(data.matches, settleBracket(next))
    } catch (err) {
      toast.error(err.message)
    }
    setBusyMatch(null)
    refresh()
  }

  const clearResult = async (match) => {
    setBusyMatch(match.id)
    try {
      if (stage.type === 'single_elim') {
        if (downstreamPlayed(match)) throw new Error('Un cruce siguiente ya tiene resultado; deshazlo primero.')
        const next = data.matches.map((m) => (m.id === match.id ? { ...m, score_a: null, score_b: null, winner_id: null, status: 'scheduled' } : m))
        await persistBracket(data.matches, settleBracket(next))
      } else {
        const r = await supabase.from('matches').update({ score_a: null, score_b: null, winner_id: null, status: 'scheduled' }).eq('id', match.id)
        if (r.error) throw new Error(r.error.message)
      }
    } catch (err) {
      toast.error(err.message)
    }
    setBusyMatch(null)
    refresh()
  }

  // Guarda cambios estructurales en la llave (agregar, quitar o reordenar cruces y rondas).
  const syncBracket = async (before, after) => {
    const fields = ['round', 'position', 'team_a', 'team_b', 'status', 'winner_id', 'score_a', 'score_b', 'best_of']
    const beforeById = new Map(before.map((m) => [m.id, m]))
    const keptIds = new Set(after.filter((m) => !m._new).map((m) => m.id))
    const toDelete = before.filter((m) => !keptIds.has(m.id)).map((m) => m.id)
    const toUpdate = after.filter((m) => !m._new && fields.some((f) => (m[f] ?? null) !== (beforeById.get(m.id)?.[f] ?? null)))
    const toInsert = after.filter((m) => m._new).map((m) => ({
      stage_id: stage.id, round: m.round, position: m.position,
      team_a: m.team_a ?? null, team_b: m.team_b ?? null,
      best_of: m.best_of, status: m.status, winner_id: m.winner_id ?? null,
      score_a: m.score_a ?? null, score_b: m.score_b ?? null,
    }))

    if (toDelete.length) {
      const del = await supabase.from('matches').delete().in('id', toDelete)
      if (del.error) throw new Error(del.error.message)
    }
    if (toUpdate.length) {
      const writes = toUpdate.map((m) => supabase.from('matches').update(Object.fromEntries(fields.map((f) => [f, m[f] ?? null]))).eq('id', m.id))
      const failed = (await Promise.all(writes)).find((r) => r.error)
      if (failed) throw new Error(failed.error.message)
    }
    if (toInsert.length) {
      const ins = await supabase.from('matches').insert(toInsert)
      if (ins.error) throw new Error(ins.error.message)
    }
    const nextTotal = totalRounds(after)
    const hasThird = after.some(isThirdPlace)
    if (nextTotal !== totalRounds(before) || hasThird !== Boolean(stage.config?.third_place)) {
      const nextConfig = { ...stage.config }
      if (nextTotal !== totalRounds(before)) {
        nextConfig.best_of_by_round = Array.from({ length: nextTotal }, (_, i) => after.find((m) => m.round === i + 1)?.best_of ?? Number(stage.config?.best_of_by_round?.[i] ?? stage.config?.best_of ?? 1))
      }
      if (hasThird) nextConfig.third_place = true
      else { delete nextConfig.third_place; delete nextConfig.best_of_third_place }
      const up = await supabase.from('stages').update({ config: nextConfig }).eq('id', stage.id)
      if (up.error) throw new Error(up.error.message)
    }
  }

  // Guarda los nuevos emparejamientos (y cruces agregados/quitados) de la 1.ª ronda.
  const savePairings = async (pairs) => {
    const placed = pairs.flatMap((p) => [p.a, p.b]).filter(Boolean)
    if (placed.length < 2) return toast.error('Coloca al menos 2 equipos en la llave.')
    if (new Set(placed).size !== placed.length) return toast.error('Un mismo equipo no puede estar repetido en la llave.')
    setBusyMatch('pairings')
    try {
      await syncBracket(data.matches, draftBracket(data.matches, pairs, stage.config))
      toast.success('Llave actualizada.')
      setDraft(null)
      setSelSlot(null)
      refresh()
    } catch (err) {
      toast.error(err.message)
    }
    setBusyMatch(null)
  }

  // Elimina directamente un cruce vacío ("Sin equipos") de la 1.ª ronda sin necesidad de entrar en edición.
  const removeEmptyMatch = async (match) => {
    if (match.round !== 1 || !isDead(match) || data.matches.some(played)) return
    const remaining = data.matches
      .filter((m) => m.round === 1 && m.id !== match.id)
      .sort((a, b) => a.position - b.position)
      .map((m) => ({ id: m.id, a: m.team_a ?? null, b: m.team_b ?? null }))
    if (remaining.length < 1) return toast.error('Debe quedar al menos un cruce en la llave.')
    setBusyMatch('pairings')
    try {
      await syncBracket(data.matches, draftBracket(data.matches, remaining, stage.config))
      toast.success('Cruce vacío eliminado.')
      refresh()
    } catch (err) {
      toast.error(err.message)
    }
    setBusyMatch(null)
  }

  // En un torneo directo, la cantidad de partidas que cuentan (panel y web) sigue a las que existen.
  const directStage = stage.config?.br_tiebreak_mode === 'direct'
  const saveDirectRounds = async (lobbies) => {
    if (!directStage) return null
    const { error: err } = await supabase.from('stages').update({ config: { ...stage.config, lobbies } }).eq('id', stage.id)
    return err
  }
  // Battle Royale: agregar una partida al final y borrar solo las pendientes (renumerando las siguientes).
  const addLobby = async () => {
    const limit = directStage ? 20 : brRounds(stage)
    if (data.matches.length >= limit) return toast.error('Esta fase ya tiene sus partidas reglamentarias. El desempate excepcional no se suma a este acumulado.')
    setBusyMatch('lobby')
    const next = Math.max(0, ...data.matches.map((m) => m.round)) + 1
    const { error: problem } = await supabase.from('matches').insert({ stage_id: stage.id, round: next, position: 0 })
    const err = problem ?? await saveDirectRounds(next)
    setBusyMatch(null)
    if (err) return toast.error(err.message)
    toast.success(`Partida ${next} agregada.`)
    refresh()
  }
  const deleteLobby = async (match) => {
    if (match.status === 'completed') return toast.error('Solo se pueden borrar partidas pendientes.')
    if (directStage && data.matches.length === 1) return toast.error('El torneo necesita al menos 1 partida.')
    if (!window.confirm(`¿Eliminar la Partida ${match.round}? Las siguientes se renumeran.`)) return
    setBusyMatch('lobby')
    const del = await supabase.from('matches').delete().eq('id', match.id)
    if (del.error) { setBusyMatch(null); return toast.error(del.error.message) }
    const later = data.matches.filter((m) => m.round > match.round)
    const moved = await Promise.all(later.map((m) => supabase.from('matches').update({ round: m.round - 1 }).eq('id', m.id)))
    const failed = moved.find((r) => r.error)?.error ?? await saveDirectRounds(data.matches.length - 1)
    setBusyMatch(null)
    if (failed) toast.error(failed.message)
    else toast.success('Partida eliminada.')
    refresh()
  }
  // Fija (o quita, con null) al campeón de la fase Battle Royale.
  const saveChampion = async (id, podiumIds) => {
    setBusyMatch('champion')
    const config = { ...stage.config }
    if (id) { config.champion = id; if (podiumIds?.length) config.podium = podiumIds; else delete config.podium; }
    else { delete config.champion; delete config.podium; }
    const { error: err } = await supabase.from('stages').update({ config }).eq('id', stage.id)
    setBusyMatch(null)
    if (err) return toast.error(err.message)
    toast.success(id ? 'Podio oficial registrado.' : 'Podio quitado.')
    setChoosingChampion(false)
    onChanged()
  }
  // Cambia los puntos de la fase y recalcula los resultados ya cargados.
  const savePoints = async (placement, kill) => {
    setBusyMatch('points')
    const config = { ...stage.config, placement_points: placement, kill_points: kill }
    const up = await supabase.from('stages').update({ config }).eq('id', stage.id)
    let failure = up.error
    if (!failure && data.results.length) {
      const rows = data.results.map((x) => ({
        match_id: x.match_id, registration_id: x.registration_id, placement: x.placement, kills: x.kills, points: brPoints(x.placement, x.kills, config),
      }))
      failure = (await supabase.from('match_results').upsert(rows, { onConflict: 'match_id,registration_id' })).error
    }
    setBusyMatch(null)
    if (failure) return toast.error(failure.message)
    toast.success('Puntos actualizados.')
    setEditingPoints(false)
    refresh()
  }
  // Guarda las salas de la fase (cuántas y en cuál juega cada equipo).
  const saveRooms = async (rooms, roomOf, slotOf, roomNames = {}) => {
    setBusyMatch('rooms')
    const config = { ...stage.config }
    if (rooms > 1) { config.rooms = rooms; config.room_of = roomOf } else { delete config.rooms; delete config.room_of }
    config.slot_of = slotOf
    if (Object.keys(roomNames).length) config.room_names = roomNames
    else delete config.room_names
    const { error: err } = await supabase.from('stages').update({ config }).eq('id', stage.id)
    setBusyMatch(null)
    if (err) return toast.error(err.message)
    toast.success('Grupos guardados.')
    setEditingRooms(false)
    onChanged()
  }
  // Marca (o reabre) una sala como terminada a mano; la partida pasa a "terminada" cuando todas sus salas lo están.
  const setRoomFinished = async (match, room, finished) => {
    const marked = new Set(stage.config?.finished?.[match.id] ?? [])
    if (finished) marked.add(room)
    else marked.delete(room)
    const config = { ...stage.config, finished: { ...(stage.config?.finished ?? {}), [match.id]: [...marked] } }
    const { error: err } = await supabase.from('stages').update({ config }).eq('id', stage.id)
    if (err) return toast.error(err.message)
    const done = lobbyState({ ...stage, config }, match.id, data.results, allTeams) === 'done'
    if (done !== (match.status === 'completed')) {
      const r = await supabase.from('matches').update({ status: done ? 'completed' : 'scheduled' }).eq('id', match.id)
      if (r.error) return toast.error(r.error.message)
    }
    toast.success(finished ? 'Grupo marcado como terminado.' : 'Grupo reabierto.')
    refresh()
  }
  // Cuántos equipos pasan a la siguiente fase (se resalta en la tabla).
  const setQualifyCount = async (value) => {
    const n = Math.floor(Number(value))
    const config = { ...stage.config }
    if (n >= 1) config.qualify_count = n
    else delete config.qualify_count
    const { error: err } = await supabase.from('stages').update({ config }).eq('id', stage.id)
    if (err) return toast.error(err.message)
    onChanged()
  }

  // Cambia el formato (BO1/BO3/BO5) de una ronda de la llave (o del 3.º puesto); los cruces ya jugados no se tocan.
  const changeRoundBo = async (round, value) => {
    const bo = Number(value)
    const pending = data.matches.filter((m) => m.round === round && m.status !== 'completed').map((m) => m.id)
    const rounds = totalRounds(data.matches)
    if (pending.length) {
      const r = await supabase.from('matches').update({ best_of: bo }).in('id', pending)
      if (r.error) return toast.error(r.error.message)
    }
    const nextConfig = round === 0
      ? { ...stage.config, best_of_third_place: bo }
      : {
        ...stage.config,
        best_of_by_round: Array.from({ length: rounds }, (_, i) => (i + 1 === round ? bo : Number(stage.config?.best_of_by_round?.[i] ?? data.matches.find((m) => m.round === i + 1)?.best_of ?? 1))),
      }
    const r2 = await supabase.from('stages').update({ config: nextConfig }).eq('id', stage.id)
    if (r2.error) return toast.error(r2.error.message)
    toast.success(`${roundName(round, rounds)}: ahora es BO${bo}.`)
    refresh()
  }

  // Agrega el partido por el 3.º puesto a una llave existente (incluyendo perdedores de semifinal si ya se jugaron).
  const addThirdPlace = async () => {
    if (data.matches.some(isThirdPlace) || !hasPlayableSemis(data.matches)) return
    setBusyMatch('third')
    try {
      const total = totalRounds(data.matches)
      const semiA = data.matches.find((m) => m.round === total - 1 && m.position === 0)
      const semiB = data.matches.find((m) => m.round === total - 1 && m.position === 1)
      const bo = Number(stage.config?.best_of_third_place) || data.matches.find((m) => m.round === total)?.best_of || 3
      const ins = await supabase.from('matches').insert({
        stage_id: stage.id, round: 0, position: 0,
        team_a: loserOf(semiA), team_b: loserOf(semiB),
        best_of: bo, status: 'scheduled', winner_id: null,
      })
      if (ins.error) throw new Error(ins.error.message)
      const up = await supabase.from('stages').update({ config: { ...stage.config, third_place: true, best_of_third_place: bo } }).eq('id', stage.id)
      if (up.error) throw new Error(up.error.message)
      toast.success('Partido por el 3.º puesto agregado.')
      refresh()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusyMatch(null)
    }
  }

  const removeThirdPlace = async (third) => {
    if (!third || played(third)) return toast.error('Deshaz primero el resultado del 3.º puesto.')
    if (!window.confirm('¿Quitar el partido por el 3.º puesto de esta llave?')) return
    setBusyMatch('third')
    try {
      const del = await supabase.from('matches').delete().eq('id', third.id)
      if (del.error) throw new Error(del.error.message)
      const nextConfig = { ...stage.config }
      delete nextConfig.third_place
      delete nextConfig.best_of_third_place
      const up = await supabase.from('stages').update({ config: nextConfig }).eq('id', stage.id)
      if (up.error) throw new Error(up.error.message)
      toast.success('Partido por el 3.º puesto quitado.')
      refresh()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusyMatch(null)
    }
  }

  const redraw = async () => {
    const played = data.matches.some((m) => m.status === 'completed' && (m.team_a && m.team_b))
    const ids = [...teamsById.values()].filter((t) => t.game_key === stage.game_key && t.status === 'approved').map((t) => t.id)
    if (ids.length < 2) return toast.error('Necesitas al menos 2 equipos aprobados.')
    const warn = played ? ' Se borrarán también los resultados ya cargados.' : ''
    if (!window.confirm(`¿Repetir el sorteo de "${stage.name}" con los ${ids.length} equipos aprobados actuales?${warn}`)) return
    setDrawing(true)
    try {
      const del = await supabase.from('matches').delete().eq('stage_id', stage.id)
      if (del.error) throw new Error(del.error.message)
      const delG = await supabase.from('groups').delete().eq('stage_id', stage.id)
      if (delG.error) throw new Error(delG.error.message)
      await generateStage({ stageId: stage.id, type: stage.type, ids, config: stage.config })
      toast.success('Sorteo realizado.')
      refresh()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setDrawing(false)
    }
  }

  if (error) return <ErrorBox error={error} />
  if (!data) return <Spinner />
  const { groups, groupTeams, results } = data
  const editing = Boolean(draft)
  const matches = editing ? draftBracket(data.matches, draft, stage.config) : data.matches

  const numbers = numberMatches(matches)
  const hasResults = data.matches.some(played)
  const initialPairs = data.matches
    .filter((m) => m.round === 1)
    .sort((a, b) => a.position - b.position)
    .map((m) => ({ id: m.id, a: m.team_a ?? null, b: m.team_b ?? null }))
  const startEditing = () => {
    setDraft(initialPairs.map((p) => ({ ...p })))
    setSelSlot(null)
  }
  // Tocar un lugar y luego otro intercambia equipos; si hay un equipo de la banca seleccionado, lo coloca ahí.
  const touchSlot = (index, side) => {
    if (selSlot?.kind === 'bench') {
      const teamId = selSlot.teamId
      setDraft((d) => d.map((pair, i) => (i === index ? { ...pair, [side]: teamId } : pair)))
      setSelSlot(null)
      return
    }
    if (!selSlot) return setSelSlot({ kind: 'slot', index, side })
    if (selSlot.index !== index || selSlot.side !== side) {
      setDraft((d) => {
        const next = d.map((pair) => ({ ...pair }))
        const tmp = next[selSlot.index][selSlot.side]
        next[selSlot.index][selSlot.side] = next[index][side]
        next[index][side] = tmp
        return next
      })
    }
    setSelSlot(null)
  }
  const touchBenchTeam = (teamId) => {
    if (selSlot?.kind === 'slot') {
      const { index, side } = selSlot
      setDraft((d) => d.map((pair, i) => (i === index ? { ...pair, [side]: teamId } : pair)))
      setSelSlot(null)
      return
    }
    if (selSlot?.kind === 'bench' && selSlot.teamId === teamId) return setSelSlot(null)
    setSelSlot({ kind: 'bench', teamId })
  }
  const clearSlot = (index, side) => {
    setDraft((d) => d.map((pair, i) => (i === index ? { ...pair, [side]: null } : pair)))
    if (selSlot?.kind === 'slot' && selSlot.index === index && selSlot.side === side) setSelSlot(null)
  }
  const addDraftMatch = () => {
    setDraft((d) => [...d, { id: null, a: null, b: null }])
  }
  const removeDraftMatch = (index) => {
    setDraft((d) => (d.length > 1 ? d.filter((_, i) => i !== index) : d))
    setSelSlot(null)
  }
  const removeEmptyDraftMatches = () => {
    setDraft((d) => {
      const nonEmpty = d.filter((p) => p.a || p.b)
      return nonEmpty.length ? nonEmpty : [d[0]]
    })
    setSelSlot(null)
  }
  const cardFor = (m, label) => (
    <MatchCard key={m.id} match={m} label={label} busy={busyMatch === m.id || editing}
      nameA={m.team_a ? teamName(m.team_a) : pendingLabel(m, 'a', matches, numbers)}
      nameB={m.team_b ? teamName(m.team_b) : pendingLabel(m, 'b', matches, numbers)}
      onNotice={stage.game_key === 'mlbb' && !editing ? () => setNoticeMatchId(m.id) : undefined}
      onAccess={stage.game_key === 'mlbb' && !editing ? () => setAccessMatchId(m.id) : undefined}
      onResult={(sa, sb) => saveResult(m, sa, sb)} onClear={() => clearResult(m)} onSchedule={() => setSchedulingMatch(m)} />
  )

  const draftChanged = editing && (
    draft.length !== initialPairs.length
    || draft.some((p, i) => p.id !== initialPairs[i]?.id || p.a !== initialPairs[i]?.a || p.b !== initialPairs[i]?.b)
  )
  const emptyDraftCount = editing ? draft.filter((p) => !p.a && !p.b).length : 0
  const unassignedTeams = (() => {
    if (!editing) return []
    const placed = new Set(draft.flatMap((p) => [p.a, p.b]).filter(Boolean))
    const initialSet = new Set(initialPairs.flatMap((p) => [p.a, p.b]).filter(Boolean))
    const candidates = new Map()
    for (const id of initialSet) {
      if (!placed.has(id) && teamsById.has(id)) candidates.set(id, { team: teamsById.get(id), fromBracket: true })
    }
    for (const t of teamsById.values()) {
      if (t.game_key === stage.game_key && t.status === 'approved' && !placed.has(t.id) && !candidates.has(t.id)) {
        candidates.set(t.id, { team: t, fromBracket: false })
      }
    }
    return [...candidates.values()].sort((x, y) => Number(y.fromBracket) - Number(x.fromBracket) || (x.team.team_name || '').localeCompare(y.team.team_name || ''))
  })()
  const qualify = stage.type === 'groups' ? Number(stage.config?.qualify_per_group) || 0 : 0

  const thirdMatch = stage.type === 'single_elim' ? matches.find(isThirdPlace) : null
  const canAddThird = stage.type === 'single_elim' && !editing && !thirdMatch && hasPlayableSemis(matches)

  let body
  if (stage.type === 'groups') {
    body = (
      <div className="grid grid--2">
        {groups.map((g) => {
          const ids = groupTeams.filter((x) => x.group_id === g.id).map((x) => x.registration_id)
          const gm = matches.filter((m) => m.group_id === g.id)
          return (
            <div className="card group-card" key={g.id}>
              <h3>{g.name}</h3>
              {qualify > 0 && <p className="hint" style={{ margin: '-4px 0 8px' }}>{qualifyText(qualify)}.</p>}
              <div className="table-wrap" style={{ marginBottom: '.8rem' }}>
                <table>
                  <thead><tr><th>#</th><th>Equipo</th><th className="num">PJ</th><th className="num">G</th><th className="num">P</th><th className="num">Dif</th><th className="num">Pts</th></tr></thead>
                  <tbody>
                    {groupStandings(ids, gm).map((r, i) => (
                      <tr key={r.id} className={i < qualify ? 'row--qualify' : undefined}><td>{i + 1}</td><td>{teamName(r.id)}</td><td className="num">{r.played}</td><td className="num">{r.wins}</td><td className="num">{r.losses}</td><td className="num">{r.diff}</td><td className="num"><strong>{r.points}</strong></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="round-matches">
                {gm.map((m) => cardFor(m, `Ronda ${m.round}`))}
              </div>
            </div>
          )
        })}
      </div>
    )
  } else if (stage.type === 'single_elim') {
    const total = totalRounds(matches)
    const r1Count = matches.filter((m) => m.round === 1).length
    const rounds = Array.from({ length: total }, (_, i) => i + 1).map((r) => ({
      round: r, name: roundName(r, total), matches: matches.filter((m) => m.round === r).sort((a, b) => a.position - b.position).map((m) => ({ key: m.id, match: m })),
    }))
    body = (
      <BracketView rounds={rounds}
        thirdPlace={thirdMatch ? { key: thirdMatch.id, match: thirdMatch } : null}
        renderHeaderExtra={(round) => {
          const current = round.matches[0]?.match.best_of ?? 1
          return (
            <select className="brv-bo" disabled={editing} aria-label={`Formato de ${round.name}`} value={current} onChange={(e) => changeRoundBo(round.round, e.target.value)}>
              <option value="1">BO1</option><option value="3">BO3</option><option value="5">BO5</option>
            </select>
          )
        }}
        renderThirdPlaceHeaderExtra={() => thirdMatch && (
          <div className="brv-third-head-actions">
            <select className="brv-bo" disabled={editing || played(thirdMatch)} aria-label="Formato de 3.º puesto" value={thirdMatch.best_of ?? 3} onChange={(e) => changeRoundBo(0, e.target.value)}>
              <option value="1">BO1</option><option value="3">BO3</option><option value="5">BO5</option>
            </select>
            {!editing && !played(thirdMatch) && (
              <button type="button" className="bm-del" disabled={busyMatch === 'third'} onClick={() => removeThirdPlace(thirdMatch)} title="Quitar partido por el 3.º puesto">
                Quitar
              </button>
            )}
          </div>
        )}
        renderThirdPlace={({ match }) => cardFor(match, `M${numbers.get(match.id)}`)}
        renderMatch={({ match }) => (editing && match.round === 1 ? (
          <SlotCard label={`Cruce ${match.position + 1}`}
            a={match.team_a ? teamName(match.team_a) : null} b={match.team_b ? teamName(match.team_b) : null}
            selected={selSlot?.kind === 'slot' && selSlot.index === match.position ? selSlot.side : null}
            canRemove={draft.length > 1}
            onTouch={(side) => touchSlot(match.position, side)}
            onClear={(side) => clearSlot(match.position, side)}
            onRemove={() => removeDraftMatch(match.position)} />
        ) : isDead(match) ? (
          <div className="bm bm--bye">
            <div className="bm-head">
              <span className="bm-num">Sin equipos</span>
              {match.round === 1 && !editing && !hasResults && r1Count > 1 && (
                <button type="button" className="bm-del" disabled={busyMatch === 'pairings'} onClick={() => removeEmptyMatch(match)} title="Eliminar este cruce vacío">
                  Eliminar
                </button>
              )}
            </div>
            <div className="bm-team bm-team--bye"><span className="bm-name">Vacío</span></div>
          </div>
        ) : isPassThrough(match, matches) ? (
          <div className="bm bm--bye">
            <div className="bm-head"><span className="bm-num">Pasa directo</span></div>
            <div className="bm-team bm-team--empty"><span className="bm-name">{passThroughLabel(match, matches, numbers)}</span></div>
            <div className="bm-team bm-team--bye"><span className="bm-name">Sin rival en esta ronda</span></div>
          </div>
        ) : isBye(match) ? (
          <div className="bm bm--bye">
            <div className="bm-head"><span className="bm-num">Bye</span></div>
            <div className="bm-team"><span className="bm-name">{teamName(match.team_a ?? match.team_b)}</span></div>
            <div className="bm-team bm-team--bye"><span className="bm-name">{match.round < total ? `Pasa directo a ${roundName(match.round + 1, total)}` : 'Pasa directo'}</span></div>
            {stage.game_key === 'mlbb' && !editing && match.round < total && (
              <div className="bm-actions">
                <button className="btn btn--sm btn--ok" type="button" onClick={() => setNoticeMatchId(match.id)}>Avisar pase directo</button>
              </div>
            )}
          </div>
        ) : cardFor(match, `M${numbers.get(match.id)}`))} />
    )
  } else {
    body = (
      <BrStageBody stage={stage} matches={matches} results={results} teams={allTeams} teamName={teamName} busy={busyMatch === 'lobby'}
        onAddLobby={addLobby} onDeleteLobby={deleteLobby} onSetQualify={setQualifyCount} onSetRoomFinished={setRoomFinished}
        onOpenLobby={(m, room) => { setOpenRoom(room); setOpenMatch(m) }} />
    )
  }

  return (
    <>
      <div className="stage-head">
        <div><h2 style={{ fontSize: '1.15rem' }}>{stage.name}</h2><p className="hint" style={{ margin: 0 }}>{STAGE_TYPES[stage.type]} · {stage.published ? 'Publicada en el sitio' : 'Borrador, no visible al público'}</p></div>
        <div className="page-actions">
          {canAddThird && (
            <button className="btn" type="button" disabled={busyMatch === 'third'} onClick={addThirdPlace}
              title="Agregar el partido por el 3.º puesto entre los perdedores de semifinal">
              {busyMatch === 'third' ? 'Agregando…' : '+ 3.º puesto'}
            </button>
          )}
          {stage.type === 'single_elim' && !draft && (
            <button className="btn" type="button" disabled={hasResults} onClick={startEditing}
              title={hasResults ? 'Hay resultados cargados: deshazlos para poder editar la llave.' : 'Cambiar emparejamientos, agregar o quitar cruces'}>
              Editar llave
            </button>
          )}
          {stage.type === 'battle_royale' && (
            <>
              <button className="btn" onClick={() => setEditingPoints(true)} type="button">Puntos de esta fase</button>
              <button className="btn" onClick={() => setEditingRooms(true)} type="button">Grupos ({Number(stage.config?.rooms) || 1})</button>
              {stage.game_key === 'ff' && <button className="btn btn--ok" type="button" onClick={() => setShowFfAccess(true)}>Accesos de sala</button>}
              <button className="btn btn--gold" onClick={() => setChoosingChampion(true)} type="button">{stage.config?.champion ? 'Editar podio oficial' : 'Confirmar podio (Top 3)'}</button>
              {stage.config?.br_tiebreak_mode !== 'direct' && <button className="btn btn--cta" onClick={() => setContinuingBr(true)} type="button">Continuar fase <span aria-hidden="true">→</span></button>}
            </>
          )}
          {stage.type === 'groups' && (
            <button className="btn btn--cta" onClick={() => setContinuing(true)} type="button">Continuar fase <span aria-hidden="true">→</span></button>
          )}
          {stage.type !== 'battle_royale' && !stage.config?.source_stage && (
            <button className="btn" onClick={redraw} disabled={drawing} type="button">{drawing ? 'Sorteando…' : 'Sortear de nuevo'}</button>
          )}
          <button className="btn btn--ok" onClick={togglePublish} type="button">{stage.published ? 'Ocultar del sitio' : 'Publicar en el sitio'}</button>
          <button className="btn btn--bad" onClick={remove} type="button">Eliminar fase</button>
        </div>
      </div>
      {stage.game_key === 'ff' && stage.type === 'battle_royale' && <ScoringComparison {...scoringReference} config={stage.config} />}
      {stage.type === 'battle_royale' && stage.config?.champion && (
        <div className="podio-banner">
          <div className="podio-banner-head">
            <span className="podio-banner-title">Podio Oficial de Ganadores</span>
            <button className="btn btn--sm btn--ghost" onClick={() => setChoosingChampion(true)} type="button">Editar podio</button>
          </div>
          <div className="podio-banner-items">
            <div className="podio-banner-item podio-banner-item--1">
              <span className="podio-banner-rank">1.º Lugar · Campeón</span>
              <strong className="podio-banner-name">{teamName(stage.config.champion)}</strong>
            </div>
            {stage.config?.podium?.[1] && (
              <div className="podio-banner-item podio-banner-item--2">
                <span className="podio-banner-rank">2.º Lugar · Subcampeón</span>
                <strong className="podio-banner-name">{teamName(stage.config.podium[1])}</strong>
              </div>
            )}
            {stage.config?.podium?.[2] && (
              <div className="podio-banner-item podio-banner-item--3">
                <span className="podio-banner-rank">3.º Lugar · Tercer Puesto</span>
                <strong className="podio-banner-name">{teamName(stage.config.podium[2])}</strong>
              </div>
            )}
          </div>
        </div>
      )}
      {editing && (
        <div className="edit-bar">
          <div className="edit-bar-top">
            <span className="hint">
              Toca dos lugares para intercambiar equipos, usa <b>+ Agregar cruce</b> o <b>Quitar</b> en cada cruce.
              {selSlot?.kind === 'slot' && <b> Elige otro lugar o un equipo sin asignar…</b>}
              {selSlot?.kind === 'bench' && <b> Elige un lugar en la llave para colocar a {teamName(selSlot.teamId)}…</b>}
            </span>
            <div className="edit-bar-actions">
              <button className="btn btn--sm" type="button" disabled={busyMatch === 'pairings'} onClick={addDraftMatch}>+ Agregar cruce</button>
              {emptyDraftCount > 0 && draft.length > 1 && (
                <button className="btn btn--sm" type="button" disabled={busyMatch === 'pairings'} onClick={removeEmptyDraftMatches}>
                  Quitar vacíos ({emptyDraftCount})
                </button>
              )}
              <button className="btn" type="button" disabled={busyMatch === 'pairings'} onClick={() => { setDraft(null); setSelSlot(null) }}>Cancelar</button>
              <button className="btn btn--primary" type="button" disabled={busyMatch === 'pairings' || !draftChanged} onClick={() => savePairings(draft)}>
                {busyMatch === 'pairings' ? 'Guardando…' : 'Guardar llave'}
              </button>
            </div>
          </div>
          {unassignedTeams.length > 0 && (
            <div className="edit-bench">
              <span className="edit-bench-label">Sin asignar ({unassignedTeams.length}):</span>
              {unassignedTeams.map(({ team }) => {
                const isSel = selSlot?.kind === 'bench' && selSlot.teamId === team.id
                return (
                  <button key={team.id} type="button" aria-pressed={isSel}
                    className={`edit-bench-chip ${isSel ? 'edit-bench-chip--sel' : ''}`}
                    onClick={() => touchBenchTeam(team.id)}>
                    {team.team_name}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
      <AssignmentScheduleLinks key={stage.id} stage={stage} matches={matches} teamName={teamName} />
      {body}
      {editingPoints && (
        <PointsModal stage={stage} scoringReference={scoringReference} hasResults={results.length > 0} busy={busyMatch === 'points'} onClose={() => setEditingPoints(false)} onSave={savePoints} />
      )}
      {editingRooms && (
        <RoomsModal teams={allTeams} rooms={Number(stage.config?.rooms) || 1} roomOf={stage.config?.room_of} hasResults={results.length > 0} slotOf={stage.config?.slot_of} roomNames={stage.config?.room_names}
          busy={busyMatch === 'rooms'} onClose={() => setEditingRooms(false)} onSave={saveRooms} />
      )}
      {choosingChampion && (
        <ChampionModal totals={battleRoyaleTotals(allTeams, results, { stage, matches: data.matches })} stage={stage} teamName={teamName} current={stage.config?.champion} currentPodium={stage.config?.podium}
          pending={matches.filter((m) => m.status !== 'completed').length} busy={busyMatch === 'champion'}
          onClose={() => setChoosingChampion(false)} onSave={saveChampion} />
      )}
      {continuingBr && (
        <ContinueBrModal stage={stage} totals={battleRoyaleTotals(allTeams, results, { stage, matches: data.matches })} teamName={teamName}
          pending={matches.filter((m) => m.status !== 'completed').length} nextPosition={nextPosition}
          onClose={() => setContinuingBr(false)} onCreated={(id) => { setContinuingBr(false); onContinued(id) }} />
      )}
      {continuing && (
        <ContinueStageModal stage={stage} groups={groups} groupTeams={groupTeams} matches={matches} teamName={teamName}
          nextPosition={nextPosition} onClose={() => setContinuing(false)} onCreated={(id) => { setContinuing(false); onContinued(id) }} />
      )}
      {schedulingMatch && (
        <ScheduleModal match={schedulingMatch} title={`Horario · ${teamName(schedulingMatch.team_a)} vs ${teamName(schedulingMatch.team_b)}`} onClose={() => setSchedulingMatch(null)} onSaved={refresh} />
      )}
      {accessMatchId && data.matches.some((m) => m.id === accessMatchId) && <MlbbMatchAccess key={accessMatchId} stage={stage} match={data.matches.find((m) => m.id === accessMatchId)} onClose={() => setAccessMatchId(null)} />}
      {showFfAccess && stage.game_key === 'ff' && stage.type === 'battle_royale' && (
        <FfSquadAccessModal stage={stage} matches={data.matches} teams={allTeams} results={results} onClose={() => setShowFfAccess(false)} />
      )}
      {noticeMatchId && data.matches.some((m) => m.id === noticeMatchId) && (
        <MlbbMatchNoticeModal key={noticeMatchId} stage={stage} match={data.matches.find((m) => m.id === noticeMatchId)} matches={data.matches} numbers={numbers} teamsById={teamsById} onClose={() => setNoticeMatchId(null)} />
      )}
      {openMatch && stage.type === 'battle_royale' && (
        <LobbyModal match={openMatch} matches={data.matches} stage={stage} teams={allTeams} results={results} initialRoom={openRoom} onClose={() => setOpenMatch(null)} onSaved={refresh} />
      )}
      {stage.type !== 'battle_royale' && matches.some((m) => m.scheduled_at) && (
        <p className="hint">Próximo horario cargado: {dateTime(matches.filter((m) => m.scheduled_at && m.status !== 'completed').map((m) => m.scheduled_at).sort()[0])}</p>
      )}
    </>
  )
}

/* --------------------------------- Página --------------------------------- */
export default function Format() {
  const scoringReference = useScoringReference()
  const [game, setGame] = useState('ff')
  const [stages, setStages] = useState(null)
  const [teams, setTeams] = useState(null)
  const [error, setError] = useState(null)
  const [activeId, setActiveId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [rules, setRules] = useState(null) // formato que dicen las bases de Free Fire

  const load = useCallback(async () => {
    const [s, t, r] = await Promise.all([
      supabase.from('stages').select('*').order('position').order('created_at'),
      supabase.from('registrations').select('id, game_key, team_name, status, edition_id, captain_name, captain_whatsapp, logo_path'),
      supabase.from('rules_sections').select('points').eq('game_key', 'ff').order('position'),
    ])
    if (s.error || t.error) return setError((s.error || t.error).message)
    setRules(r.error ? null : rulesFormat(r.data.flatMap((row) => row.points))) // sin bases se elige a mano
    setStages(s.data)
    setTeams(t.data)
  }, [])
  useEffect(() => { load() }, [load])

  const teamsById = useMemo(() => new Map((teams ?? []).map((t) => [t.id, t])), [teams])
  const gameStages = useMemo(() => (stages ?? []).filter((s) => s.game_key === game), [stages, game])
  const approved = useMemo(() => (teams ?? []).filter((t) => t.game_key === game && t.status === 'approved'), [teams, game])
  // Sin fase elegida se abre la última (por ejemplo, la Gran final).
  const active = gameStages.find((s) => s.id === activeId) ?? gameStages.at(-1) ?? null

  if (error) return <ErrorBox error={error} />
  if (!stages || !teams) return <Spinner />
  return (
    <>
      <PageHeader eyebrow="Torneo" title="Grupos y llaves" subtitle="Genera grupos y llaves con los equipos aprobados, carga resultados y publícalos en el sitio."
        actions={<button className="btn btn--outline" onClick={() => setCreating(true)} type="button">+ Nueva fase</button>} />
      <div className="tabs">
        {['ff', 'mlbb'].map((g) => (
          <button key={g} type="button" className={`tab ${game === g ? 'tab--active' : ''}`} onClick={() => { setGame(g); setActiveId(null) }}>{GAME_LABEL[g]}</button>
        ))}
        <span className="hint" style={{ alignSelf: 'center' }}>{approved.length} equipos aprobados</span>
      </div>
      {gameStages.length > 0 && (
        <div className="tabs">
          {gameStages.map((s) => (
            <button key={s.id} type="button" className={`tab ${active?.id === s.id ? 'tab--active' : ''}`} onClick={() => setActiveId(s.id)}>
              <span className={`dot ${s.published ? 'dot--on' : ''}`} aria-hidden="true" />{s.name}
            </button>
          ))}
        </div>
      )}
      {active ? (
        <StageView key={active.id} stage={active} scoringReference={scoringReference} teamsById={teamsById} nextPosition={gameStages.length} onChanged={load}
          onContinued={(id) => { setActiveId(id); load() }} onDeleted={() => { setActiveId(null); load() }} />
      ) : (
        <p className="empty">Aún no hay fases para {GAME_LABEL[game]}. Crea la primera con “Nueva fase”.</p>
      )}
      {creating && (
        <NewStageModal gameKey={game} rules={game === 'ff' ? rules : null} scoringReference={scoringReference} teams={approved} nextPosition={gameStages.length} onClose={() => setCreating(false)} onCreated={(id) => { setActiveId(id); load() }} />
      )}
    </>
  )
}
