import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useToast } from '../context/ToastContext'
import { Modal } from './ui'
import { prepareWhatsAppLaunch } from '../lib/whatsappLaunch'
import { isBye, pendingLabel, roundName, totalRounds } from '../lib/bracket'
import {
  mlbbByeNoticeLink,
  mlbbByeNoticeMessage,
  mlbbMatchNoticeLink,
  mlbbMatchNoticeMessage,
} from '../lib/mlbbMatchNoticeWhatsApp'

export default function MlbbMatchNoticeModal({ stage, match, matches, numbers, teamsById, onClose }) {
  const toast = useToast()
  const [linkedEvent, setLinkedEvent] = useState(null)
  const [opened, setOpened] = useState({})
  const [previewId, setPreviewId] = useState(null)
  const [target, setTarget] = useState(() => {
    try { return window.localStorage.getItem('ragnarok:team-whatsapp-target') === 'app' ? 'app' : 'web' } catch { return 'web' }
  })

  const bye = isBye(match)
  const total = stage.type === 'single_elim' ? totalRounds(matches) : 0
  const currentRoundName = stage.type === 'single_elim' ? roundName(match.round, total) : `Ronda ${match.round}`
  const matchLabel = stage.type === 'single_elim' && numbers.get(match.id) ? `M${numbers.get(match.id)}` : null

  // Si el cruce tiene un bloque vinculado al cronograma, se toma su título y horario como respaldo.
  useEffect(() => {
    if (bye || !match?.id || !stage?.edition_id) return undefined
    let active = true
    supabase
      .from('team_assignment_links')
      .select('event_id')
      .eq('stage_id', stage.id)
      .eq('edition_id', stage.edition_id)
      .eq('match_id', match.id)
      .maybeSingle()
      .then(async ({ data: link }) => {
        if (!active || !link?.event_id) return
        const { data: ev } = await supabase
          .from('schedule_events')
          .select('title, starts_at')
          .eq('id', link.event_id)
          .maybeSingle()
        if (active && ev) setLinkedEvent(ev)
      })
      .catch(() => { /* Si no existe vínculo o migración 039, continúa con los datos del cruce. */ })
    return () => { active = false }
  }, [bye, match?.id, stage?.id, stage?.edition_id])

  const chooseTarget = (value) => {
    setTarget(value)
    try { window.localStorage.setItem('ragnarok:team-whatsapp-target', value) } catch { /* Conserva la elección en memoria. */ }
  }

  let rows = []
  let title = 'Avisar cruce · MLBB'
  let subtitle = ''
  let missingSchedule = false

  if (bye) {
    const teamId = match.team_a ?? match.team_b
    const team = teamsById.get(teamId)
    const nextMatch = matches.find((m) => m.round === match.round + 1 && m.position === Math.floor(match.position / 2))
    const nextRound = roundName(match.round + 1, total)
    const otherSide = match.position % 2 === 0 ? 'b' : 'a'
    const otherTeamId = nextMatch ? (otherSide === 'a' ? nextMatch.team_a : nextMatch.team_b) : null
    const otherTeam = otherTeamId ? teamsById.get(otherTeamId) : null
    const nextRivalLabel = otherTeam?.team_name
      ?? (nextMatch ? pendingLabel(nextMatch, otherSide, matches, numbers) : '')
    const context = {
      team_name: team?.team_name,
      whatsapp: team?.captain_whatsapp,
      stage_name: stage.name,
      current_round_name: currentRoundName,
      next_round_name: nextRound,
      next_rival_label: nextRivalLabel === 'Sin rival' || nextRivalLabel === 'Por definir' ? '' : nextRivalLabel,
      next_rival_known: Boolean(otherTeam?.team_name),
      next_scheduled_at: nextMatch?.scheduled_at ?? null,
    }
    title = 'Avisar pase directo · MLBB'
    subtitle = `${team?.team_name ?? 'Equipo'} → ${nextRound}`
    if (team) {
      rows = [{
        id: team.id,
        team,
        message: mlbbByeNoticeMessage(context),
        href: mlbbByeNoticeLink(context),
      }]
    }
  } else {
    const teamA = teamsById.get(match.team_a)
    const teamB = teamsById.get(match.team_b)
    const effectiveWhen = match.scheduled_at ?? linkedEvent?.starts_at ?? null
    missingSchedule = !effectiveWhen
    subtitle = `${teamA?.team_name ?? '—'} vs ${teamB?.team_name ?? '—'}`
    rows = [[teamA, teamB], [teamB, teamA]]
      .filter(([team, rival]) => Boolean(team && rival))
      .map(([team, rival]) => {
        const context = {
          team_name: team.team_name,
          whatsapp: team.captain_whatsapp,
          rival_name: rival.team_name,
          stage_name: stage.name,
          round_label: currentRoundName,
          match_label: matchLabel,
          best_of: match.best_of,
          event_title: linkedEvent?.title ?? null,
          scheduled_at: effectiveWhen,
        }
        return {
          id: team.id,
          team,
          message: mlbbMatchNoticeMessage(context),
          href: mlbbMatchNoticeLink(context),
        }
      })
  }

  const activeRow = rows.find((r) => r.id === previewId) ?? rows[0] ?? null

  const send = (row) => {
    if (!row.href) return toast.error('Revisa que el capitán tenga un número de WhatsApp válido.')
    let launch
    try {
      launch = prepareWhatsAppLaunch(target)
      launch.open(row.href)
      setOpened((prev) => ({ ...prev, [row.id]: (prev[row.id] ?? 0) + 1 }))
    } catch (err) {
      launch?.close()
      toast.error(err.message || 'No se pudo abrir WhatsApp.')
    }
  }

  return (
    <Modal title={title} onClose={onClose} wide>
      {subtitle && <h3 style={{ margin: 0 }}>{subtitle}</h3>}
      {missingSchedule && (
        <p className="pv-caption pv-caption--warn" style={{ margin: 0 }}>
          Este cruce aún no tiene fecha y hora cargada (+ Hora). El mensaje enviará «Horario: Por confirmar».
        </p>
      )}
      <div className="filter-bar">
        <span className="hint">Abrir WhatsApp en:</span>
        <div className="seg" role="group" aria-label="Dónde abrir el aviso de cruce MLBB">
          {[['app', 'Aplicación instalada'], ['web', 'Navegador']].map(([value, label]) => (
            <button key={value} type="button" className={`seg-btn ${target === value ? 'seg-btn--on' : ''}`}
              aria-pressed={target === value} onClick={() => chooseTarget(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Equipo</th>
              <th>Capitán / WhatsApp</th>
              <th>Aviso</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td><strong>{row.team.team_name}</strong></td>
                <td>
                  {row.team.captain_name || 'Capitán'}
                  <small className="tm-cell-note">{row.team.captain_whatsapp || 'Sin WhatsApp registrado'}</small>
                </td>
                <td>
                  <div className="row-actions">
                    <button type="button" className="btn btn--sm btn--ok" disabled={!row.href} onClick={() => send(row)}>
                      Enviar a capitán
                    </button>
                    {rows.length > 1 && (
                      <button type="button" className={`btn btn--sm ${activeRow?.id === row.id ? 'btn--outline' : 'btn--ghost'}`} onClick={() => setPreviewId(row.id)}>
                        Ver mensaje
                      </button>
                    )}
                    {opened[row.id] > 0 && <span className="hint" title="Veces abierto en esta sesión">Abierto ({opened[row.id]})</span>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {activeRow?.message && (
        <div className="wa-preview">
          <div className="wa-preview-head">
            <span>Vista previa para <b>{activeRow.team.team_name}</b></span>
          </div>
          <pre className="wa-preview-body">{activeRow.message}</pre>
        </div>
      )}

      <p className="hint" style={{ margin: 0 }}>
        Solo prepara el aviso informativo del cruce (rival, fecha/hora e indicaciones). El ID y contraseña de la sala se envían aparte desde «Acceso de sala».
      </p>
    </Modal>
  )
}
