import { useEffect, useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'
import { useToast } from '../../../app/context/ToastContext'
import { battleRoyaleTotals, brTieDescription, compareBattleRoyale } from '../../standings/lib/standings'
import { resolveSlots } from '../lib/bracket'
import { brRoomLabel, roomOfStage, roomState, STATE_LABEL } from '../lib/rooms'
import { squadAiPrompt } from '../lib/squadResultImport'
import BrGroupNavigation from './BrGroupNavigation'
import { prepareTeamLogoZip, safeZipName, saveLogoDownload } from '../../../shared/lib/teamLogoExports'
import { publicUrl } from '../../../shared/lib/storage'
import defaultTeamLogo from '../../../shared/assets/default-team-logo.png'
import WhatsAppLink from '../../../shared/components/WhatsAppLink'
import { qualifiedNoticeLink, roomEventDates, stageStartsAt } from '../lib/qualifiedWhatsApp'

const fetchBlob = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error('Logo no disponible')
  return response.blob()
}

// Cada grupo reúne su tabla acumulada y sus partidas; conserva los IDs de sala.
export default function BrStageBody({ stage, matches, results, teams, teamName, busy, onAddLobby, onDeleteLobby, onSetQualify, onOpenLobby, onSetRoomFinished }) {
  const rooms = Number(stage.config?.rooms) || 1
  const roomOf = roomOfStage(stage)
  const qualifyCount = Number(stage.config?.qualify_count) || 0
  const direct = stage.config?.br_tiebreak_mode === 'direct' // sin fase siguiente
  const champion = stage.config?.champion
  const podium = stage.config?.podium || (champion ? [champion] : [])
  const totals = battleRoyaleTotals(teams, results, { stage, matches })
  const slots = resolveSlots(teams, roomOf, stage.config?.slot_of) // número fijo de cada equipo en su sala
  // Fase creada con «Continuar fase»: se puede avisar a cada clasificado por WhatsApp.
  const isQualifiedStage = Array.isArray(stage.config?.participants)
  const startsAt = stageStartsAt(matches)
  // Fecha del aviso: la del evento del cronograma vinculado a cada grupo; si no hay, la de las partidas.
  const [roomDates, setRoomDates] = useState({})
  // Clics en «Avisar clasificado» por equipo (migración 055). null = contador no disponible.
  const [noticeCounts, setNoticeCounts] = useState(null)
  useEffect(() => {
    if (!isQualifiedStage) return undefined
    let active = true
    ;(async () => {
      const links = await supabase.from('team_assignment_links').select('room_no, event_id').eq('stage_id', stage.id).eq('edition_id', stage.edition_id)
      const ids = (links.data ?? []).map((l) => l.event_id)
      const events = ids.length && !links.error ? await supabase.from('schedule_events').select('id, starts_at').in('id', ids) : { data: [] }
      if (active) setRoomDates(links.error || events.error ? {} : roomEventDates(links.data, events.data))
      const clicks = await supabase.from('ff_qualified_notice_clicks').select('registration_id, click_count').eq('stage_id', stage.id)
      if (active) setNoticeCounts(clicks.error ? null : Object.fromEntries((clicks.data ?? []).map((c) => [c.registration_id, c.click_count])))
    })()
    return () => { active = false }
  }, [isQualifiedStage, stage.id, stage.edition_id])
  const countNotice = async (teamId) => {
    const { data, error: problem } = await supabase.rpc('count_ff_qualified_notice_click', { p_edition_id: stage.edition_id, p_stage_id: stage.id, p_registration_id: teamId })
    if (problem) {
      if (noticeCounts !== null) toast.error('No se guardó el contador del aviso: ' + problem.message)
      return
    }
    setNoticeCounts((old) => ({ ...(old ?? {}), [teamId]: Math.max(old?.[teamId] ?? 0, data.click_count) }))
  }

  const toast = useToast()
  const [copiedAi, setCopiedAi] = useState(false)
  const [downloadingLogos, setDownloadingLogos] = useState(false)

  // ZIP con los logos de un grupo; los equipos sin logo usan el logo de Ragnarok.
  const downloadGroupLogos = async (room) => {
    if (downloadingLogos) return
    const groupTeams = teams.filter((t) => roomOf(t.id) === room).sort((a, b) => (slots[a.id] ?? 999) - (slots[b.id] ?? 999))
    if (!groupTeams.length) return toast.error('No hay equipos en este grupo.')
    const name = brRoomLabel(stage, room)
    setDownloadingLogos(true)
    try {
      const result = await prepareTeamLogoZip(groupTeams, (team) => fetchBlob(publicUrl('team-logos', team.logo_path)), {
        folder: name, fallbackLogo: () => fetchBlob(defaultTeamLogo), note: `Logos de ${name} · ${stage.name}.`,
      })
      if (!result.bytes) return toast.error('No se pudo preparar ningún logo de este grupo.')
      saveLogoDownload(new Blob([result.bytes], { type: 'application/zip' }), `logos-${safeZipName(stage.name, 'fase')}-${safeZipName(name)}.zip`)
      const missing = groupTeams.length - result.included - result.defaulted.length
      toast.success(`${result.included} logos descargados${result.defaulted.length ? ` · ${result.defaulted.length} con el logo de Ragnarok` : ''}${missing ? ` · ${missing} no se pudieron incluir (ver Resumen.txt)` : ''}.`)
    } catch (problem) {
      toast.error(problem.message || 'No se pudo preparar el ZIP de logos.')
    } finally {
      setDownloadingLogos(false)
    }
  }

  const copyRoomForAi = async (room, match) => {
    if (!match) return toast.error('Crea las partidas de esta fase antes de copiar el prompt.')
    const roomTeams = teams.filter((t) => roomOf(t.id) === room)
    if (!roomTeams.length) return toast.error('No hay equipos en este grupo.')

    const teamIds = roomTeams.map((t) => t.id)
    const { data: players, error } = await supabase
      .from('players')
      .select('registration_id, slot, is_substitute, nickname, game_player_id')
      .in('registration_id', teamIds)
      .order('slot')

    if (error) return toast.error('Error al cargar integrantes del grupo.')

    const playersByTeam = new Map()
    ;(players || []).forEach((p) => {
      playersByTeam.set(p.registration_id, [...(playersByTeam.get(p.registration_id) ?? []), p])
    })

    try {
      const promptText = squadAiPrompt({ stage, match, matches, room, teams: roomTeams.map((t) => ({
        id: t.id, name: teamName(t.id), slot: slots[t.id], players: playersByTeam.get(t.id) ?? [],
      })) })
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(promptText)
      } else {
        const ta = document.createElement('textarea')
        ta.value = promptText
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.focus()
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopiedAi(true)
      toast.success('Prompt del grupo copiado con todas sus partidas. Indica a la IA qué partida muestran las capturas.')
      setTimeout(() => setCopiedAi(false), 3000)
    } catch (problem) {
      toast.error(problem.message || 'No se pudo copiar automáticamente al portapapeles.')
    }
  }

  const [view, setView] = useState({ kind: 'table', room: 1 })
  const label = (room) => brRoomLabel(stage, room)
  const roomInfo = (m, room) => roomState(stage, m.id, room, results, teams)

  // --- panel derecho
  let panel
  if (view.kind === 'table') {
    const rows = totals.filter((r) => roomOf(r.id) === view.room)
    panel = (
      <div className="card">
        <h2>{rooms > 1 ? `${label(view.room)} · tabla acumulada` : 'Tabla general'}
          {!direct && <label className="qualify-field">{rooms > 1 ? 'Pasan por grupo' : 'Pasan a la siguiente fase'}
            <input type="number" min="0" max={rows.length || undefined} placeholder="—" defaultValue={qualifyCount || ''} key={qualifyCount}
              onBlur={(e) => { if (Number(e.target.value || 0) !== qualifyCount) onSetQualify(e.target.value) }} />
          </label>}
        </h2>
        <div className="foot-actions" style={{ marginBottom: 12 }}>
          <span className="hint">Un solo prompt para todas las partidas de este grupo. En la IA indica «Partida 1», «Partida 2», etc.</span>
          <button className="btn btn--sm btn--ai" type="button" disabled={busy || !matches.length} onClick={() => copyRoomForAi(view.room, matches[0])}>Copiar para IA</button>
          <button className="btn btn--sm" type="button" disabled={downloadingLogos || !rows.length} onClick={() => downloadGroupLogos(view.room)}
            title="Descarga en un ZIP los logos de los equipos de este grupo. Los equipos sin logo llevan el logo de Ragnarok.">{downloadingLogos ? 'Preparando ZIP…' : `Descargar logos${rooms > 1 ? ` · ${label(view.room)}` : ''}`}</button>
        </div>
        <div className="table-wrap"><table>
          <thead><tr><th title="Posición en la tabla">Pos.</th><th title="Slot fijo del equipo en la sala del juego">Slot</th><th>Equipo</th><th className="num">PJ</th><th className="num" title="Booyahs">Booyah</th><th className="num">Kills</th><th className="num">Pts</th>{isQualifiedStage && <th>Aviso</th>}</tr></thead>
          <tbody>{rows.map((r, i) => {
            const pIdx = podium.indexOf(r.id)
            const isChamp = pIdx === 0
            const isSilver = pIdx === 1
            const isBronze = pIdx === 2
            const rowCls = isChamp ? 'row--champion' : isSilver ? 'row--silver' : isBronze ? 'row--bronze' : qualifyCount && i < qualifyCount ? 'row--qualify' : undefined
            return (
              <tr key={r.id} className={rowCls}>
              <td>{i + 1}{stage.config?.br_tiebreak_mode && rows.some((other) => other.id !== r.id && compareBattleRoyale(r, other, stage.config.br_tiebreak_mode) === 0) && <small className="hint">Empate</small>}</td><td><span className="slot-chip">{slots[r.id]}</span></td><td>{teamName(r.id)}{isChamp && <span className="badge badge--phase-champion" style={{ marginLeft: 8 }}>Campeón</span>}{isSilver && <span className="badge badge--phase-silver" style={{ marginLeft: 8 }}>Subcampeón</span>}{isBronze && <span className="badge badge--phase-bronze" style={{ marginLeft: 8 }}>3.º Puesto</span>}</td>
              <td className="num">{r.played}</td><td className="num">{r.wins}</td><td className="num">{r.kills}</td><td className="num"><strong>{r.points}</strong></td>
              {isQualifiedStage && <td>{(() => {
                const href = qualifiedNoticeLink({ stage, team: teams.find((t) => t.id === r.id), slot: slots[r.id], group: rooms > 1 ? label(roomOf(r.id)) : '', startsAt: roomDates[roomOf(r.id)] ?? startsAt })
                return <>{href ? <WhatsAppLink className="btn btn--sm btn--ok" href={href} onClick={() => { void countNotice(r.id) }}>Avisar clasificado</WhatsAppLink>
                  : <button className="btn btn--sm" type="button" disabled title="Revisa el WhatsApp del capitán.">Avisar clasificado</button>}
                  {' '}<span className="hint" title={noticeCounts === null ? 'Contador disponible al aplicar la migración 055' : 'Clics en Avisar clasificado'}>{noticeCounts === null ? '—' : noticeCounts[r.id] ?? 0}</span></>
              })()}</td>}
            </tr>
          )
          })}</tbody>
        </table></div>
        {rows.length === 0 && <p className="empty">Sin equipos en este grupo.</p>}
        <p className="hint">Desempate: {brTieDescription(stage)} Los empates que afecten cupos o premios requieren una partida adicional según las bases.</p>
        {qualifyCount > 0 && <p className="hint" style={{ marginTop: 8 }}>{rooms > 1 ? `Pasan los ${qualifyCount} primeros de cada grupo` : `Pasan los ${qualifyCount} primeros`} (en verde, sujeto a resolver empates).</p>}
      </div>
    )
  } else {
    const match = matches.find((m) => m.id === view.matchId)
    const room = view.room
    const placed = match ? results.filter((r) => r.match_id === match.id && roomOf(r.registration_id) === room).sort((a, b) => (a.placement ?? Infinity) - (b.placement ?? Infinity) || 0) : []
    const placedIds = new Set(placed.map((r) => r.registration_id))
    const info = match ? roomInfo(match, room) : null
    const waiting = teams.filter((t) => roomOf(t.id) === room && !placedIds.has(t.id)).sort((a, b) => slots[a.id] - slots[b.id])
    panel = match && (
      <div className="card">
        <h2>{rooms > 1 ? `${label(room)} · ` : ''}Partida {match.round}
          <span className={`room-state room-state--${info.state}`}><i className={`state-dot state-dot--${info.state}`} />{STATE_LABEL[info.state]}</span>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            {info.state === 'done'
              ? info.marked && <button className="btn btn--sm" type="button" onClick={() => onSetRoomFinished(match, room, false)}>Reabrir</button>
              : info.state === 'live' && <button className="btn btn--sm btn--ok" type="button" onClick={() => onSetRoomFinished(match, room, true)} title="Termina aunque falten equipos por colocar">Marcar terminada</button>}
            <button
              className={`btn btn--sm ${copiedAi ? 'btn--ai-done' : 'btn--ai'}`}
              type="button"
              onClick={() => copyRoomForAi(room, match)}
              title="Copiar nómina y catálogo de todas las partidas de este grupo para usar en el mismo chat de IA"
            >
              {copiedAi ? 'Copiado para IA' : 'Copiar para IA'}
            </button>
            <button className="btn btn--sm btn--primary" type="button" onClick={() => onOpenLobby(match, room)}>
              {placed.length ? 'Editar resultado' : 'Cargar resultado'}
            </button>
          </span>
        </h2>
        {info.total > 0 && <p className="hint" style={{ margin: '-6px 0 10px' }}>{info.placed} de {info.total} equipos con puesto.</p>}
        <div className="table-wrap"><table>
          <thead><tr><th>Puesto</th><th>Slot</th><th>Equipo</th><th className="num">Kills</th><th className="num">Pts</th></tr></thead>
          <tbody>
            {placed.map((r) => (
              <tr key={r.registration_id}><td><strong>{r.absent ? 'Ausente' : r.placement}</strong></td><td><span className="slot-chip">{slots[r.registration_id]}</span></td><td>{teamName(r.registration_id)}</td><td className="num">{r.kills}</td><td className="num"><strong>{Number(r.points)}</strong></td></tr>
            ))}
            {waiting.map((t) => (
              <tr key={t.id} className="row--waiting"><td>—</td><td><span className="slot-chip">{slots[t.id]}</span></td><td>{teamName(t.id)}</td><td className="num">—</td><td className="num">—</td></tr>
            ))}
          </tbody>
        </table></div>
        {placed.length === 0 && <p className="hint" style={{ marginTop: 8 }}>Aún sin resultado en este grupo.</p>}
      </div>
    )
  }

  return (
    <div className="br-layout">
      <BrGroupNavigation stage={stage} matches={matches} results={results} teams={teams} view={view} onSelect={setView}
        busy={busy} onAddLobby={onAddLobby} onDeleteLobby={onDeleteLobby} />
      <div className="br-tables">{panel}</div>
    </div>
  )
}
