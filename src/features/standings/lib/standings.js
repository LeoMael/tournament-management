// Clasificación general por equipo. Solo lógica pura (sin Supabase).
//
// Puntos:
//  - Fase de grupos: 3 por victoria (igual que la tabla de cada grupo).
//  - Battle Royale: suma de los puntos de cada sala (posición + kills).
//  - Eliminación directa: no da puntos; solo cuenta partidos y victorias.
// Los byes (cruce sin rival) no cuentan como partido.

export function computeStandings(teams, stages, matches, results) {
  const stageById = new Map(stages.map((s) => [s.id, s]))
  const rows = new Map(teams.map((team) => [team.id, { team, played: 0, wins: 0, losses: 0, diff: 0, kills: 0, points: 0 }]))

  for (const m of matches) {
    const type = stageById.get(m.stage_id)?.type
    if (!type || type === 'battle_royale') continue
    if (m.status !== 'completed' || !m.team_a || !m.team_b || !m.winner_id) continue
    const a = rows.get(m.team_a)
    const b = rows.get(m.team_b)
    if (!a || !b) continue
    a.played++; b.played++
    a.diff += (m.score_a ?? 0) - (m.score_b ?? 0)
    b.diff += (m.score_b ?? 0) - (m.score_a ?? 0)
    const winner = m.winner_id === m.team_a ? a : b
    const loser = winner === a ? b : a
    winner.wins++
    loser.losses++
    if (type === 'groups') winner.points += 3
  }

  const matchStage = new Map(matches.map((m) => [m.id, m.stage_id]))
  for (const r of results) {
    if (stageById.get(matchStage.get(r.match_id))?.type !== 'battle_royale') continue
    const row = rows.get(r.registration_id)
    if (!row) continue
    if (!r.absent) row.played++
    row.points += Number(r.points)
    row.kills += r.kills
    if (r.placement === 1) row.wins++
  }

  // Activos primero (por puntos, victorias, diferencia, kills); los retirados al final, sin número.
  const sorted = [...rows.values()].sort((x, y) =>
    (x.team.status === 'withdrawn') - (y.team.status === 'withdrawn')
    || y.points - x.points || y.wins - x.wins || y.diff - x.diff || y.kills - x.kills
    || x.team.team_name.localeCompare(y.team.team_name))
  let rank = 0
  return sorted.map((row) => ({ ...row, rank: row.team.status === 'withdrawn' ? null : ++rank }))
}

// En qué fase está cada equipo (según las fases creadas del juego, en orden):
//  - 'champion'   : ganó la final de la última llave
//  - 'playing'    : sigue en la última fase
//  - 'eliminated' : cayó en una llave (o no clasificó de grupos a una fase posterior)
// Devuelve Map(id -> { tone, label }).
export function teamPhases(teams, stages, matches, results) {
  const ordered = [...stages].sort((a, b) => a.position - b.position || String(a.created_at).localeCompare(String(b.created_at)))
  const out = new Map()
  if (!ordered.length) return out
  const last = ordered.length - 1
  const inStage = ordered.map((s) => {
    const ids = new Set()
    matches.filter((m) => m.stage_id === s.id).forEach((m) => { if (m.team_a) ids.add(m.team_a); if (m.team_b) ids.add(m.team_b) })
    const matchIds = new Set(matches.filter((m) => m.stage_id === s.id).map((m) => m.id))
    results.filter((r) => matchIds.has(r.match_id)).forEach((r) => ids.add(r.registration_id))
    // Fases creadas con "Continuar fase" guardan quiénes participan aunque aún no tengan partidas jugadas.
    ;(s.config?.participants ?? []).forEach((id) => ids.add(id))
    return ids
  })

  for (const t of teams) {
    if (t.status === 'withdrawn') continue
    let idx = -1
    inStage.forEach((ids, i) => { if (ids.has(t.id)) idx = i })
    if (idx === -1) { out.set(t.id, { tone: 'idle', label: 'Sin fase' }); continue }
    const stage = ordered[idx]
    if (idx < last) {
      out.set(t.id, { tone: 'out', label: stage.type === 'single_elim' ? `Eliminado · ${stage.name}` : 'No clasificó' })
      continue
    }
    if (stage.type === 'battle_royale' && stage.config?.champion) {
      const podium = stage.config?.podium || [stage.config.champion]
      if (podium[0] === t.id) out.set(t.id, { tone: 'champion', label: 'Campeón' })
      else if (podium[1] === t.id) out.set(t.id, { tone: 'approved', label: 'Subcampeón' })
      else if (podium[2] === t.id) out.set(t.id, { tone: 'approved', label: '3.º Puesto' })
      else out.set(t.id, { tone: 'out', label: `Terminó · ${stage.name}` })
      continue
    }
    if (stage.type === 'single_elim') {
      const stageMatches = matches.filter((m) => m.stage_id === stage.id)
      const total = Math.max(0, ...stageMatches.filter((m) => m.round > 0).map((m) => m.round))
      const mine = stageMatches.filter((m) => (m.team_a === t.id || m.team_b === t.id) && m.team_a && m.team_b)
      const final = mine.find((m) => m.round === total && m.status === 'completed' && m.winner_id)
      if (final) {
        out.set(t.id, final.winner_id === t.id ? { tone: 'champion', label: 'Campeón' } : { tone: 'approved', label: 'Subcampeón' })
        continue
      }
      const third = stageMatches.find((m) => m.round === 0 && (m.team_a === t.id || m.team_b === t.id))
      if (third) {
        if (third.status === 'completed' && third.winner_id) {
          out.set(t.id, third.winner_id === t.id ? { tone: 'approved', label: '3.º Puesto' } : { tone: 'out', label: '4.º Puesto' })
        } else {
          out.set(t.id, { tone: 'playing', label: 'En juego · 3.º puesto' })
        }
        continue
      }
      const lost = mine.find((m) => m.round > 0 && m.status === 'completed' && m.winner_id && m.winner_id !== t.id)
      if (lost) { out.set(t.id, { tone: 'out', label: `Eliminado · ${roundLabel(lost.round, total)}` }); continue }
    }
    out.set(t.id, { tone: 'playing', label: `En juego · ${stage.name}` })
  }
  return out
}

function roundLabel(round, total) {
  const fromEnd = total - round
  if (fromEnd === 0) return 'Final'
  if (fromEnd === 1) return 'Semifinal'
  if (fromEnd === 2) return 'Cuartos de final'
  return `Ronda ${round}`
}

// Partidas que cuentan en la fase: 2 en la clasificatoria, 3 en la Gran Final y las que se eligieron
// en el panel (`lobbies`) para un torneo directo, que se juega sin final. Las fases antiguas no tienen límite.
export function brRounds(stage) {
  const mode = stage?.config?.br_tiebreak_mode
  if (mode === 'qualifier') return 2
  if (mode === 'final') return 3
  if (mode === 'direct') return Math.max(1, Math.floor(Number(stage.config.lobbies)) || 1)
  return Infinity
}

// Tabla de la fase: las reglas nuevas distinguen clasificatoria y final; las antiguas no se reinterpretan.
export function battleRoyaleTotals(teams, results, { stage, matches = [] } = {}) {
  const mode = stage?.game_key === 'ff' ? stage.config?.br_tiebreak_mode : null
  const regulationRounds = mode ? brRounds(stage) : Infinity
  const scopedMatches = stage ? matches.filter((m) => m.stage_id === stage.id && m.round <= regulationRounds) : matches
  const matchIds = new Set(scopedMatches.map((m) => m.id))
  const lastRound = mode ? regulationRounds : Math.max(0, ...scopedMatches.map((m) => m.round))
  const lastIds = new Set(scopedMatches.filter((m) => m.round === lastRound).map((m) => m.id))
  const rows = teams.map((t) => {
    const mine = results.filter((r) => r.registration_id === t.id && (!stage || matchIds.has(r.match_id)))
    const last = mine.find((r) => lastIds.has(r.match_id))
    return {
      id: t.id,
      played: mine.filter((r) => !r.absent).length,
      points: mine.reduce((sum, r) => sum + Number(r.points), 0),
      kills: mine.reduce((sum, r) => sum + r.kills, 0),
      wins: mine.filter((r) => r.placement === 1).length,
      ...(mode ? { lastPlacement: last && !last.absent && last.placement != null ? last.placement : null } : {}),
    }
  })
  return rows.sort((a, b) => compareBattleRoyale(a, b, mode))
}

export function compareBattleRoyale(a, b, mode) {
  if (mode === 'qualifier') return b.points - a.points || b.kills - a.kills || (a.lastPlacement ?? Infinity) - (b.lastPlacement ?? Infinity) || 0
  if (mode === 'final' || mode === 'direct') return b.points - a.points || b.wins - a.wins || b.kills - a.kills || (a.lastPlacement ?? Infinity) - (b.lastPlacement ?? Infinity) || 0
  return b.points - a.points || b.wins - a.wins || b.kills - a.kills
}

export const brTieDescription = (stage) => stage.config?.br_tiebreak_mode === 'qualifier'
  ? 'Puntos → kills acumuladas → posición en la última partida. Sin Booyahs como desempate.'
  : ['final', 'direct'].includes(stage.config?.br_tiebreak_mode)
    ? 'Puntos → Booyahs → kills → posición en la última partida. Solo resultados de esta fase.'
    : 'Regla anterior: puntos → Booyahs → kills.'

// Vista general FF: la fase actual comienza en cero; no suma la clasificatoria a la final.
// Las fases antiguas sin regla explícita conservan su comportamiento anterior.
export function currentFfStandings(teams, stages, matches, results) {
  const stage = stages.filter((s) => s.game_key === 'ff' && s.type === 'battle_royale')
    .sort((a, b) => a.position - b.position || String(a.created_at).localeCompare(String(b.created_at))).at(-1)
  if (!stage?.config?.br_tiebreak_mode) return computeStandings(teams, stages, matches, results)
  const participants = teams.filter((t) => !stage.config.participants || stage.config.participants.includes(t.id))
  const totals = battleRoyaleTotals(participants, results, { stage, matches })
  const podium = stage.config.podium ?? []
  totals.sort((a, b) => compareBattleRoyale(a, b, stage.config.br_tiebreak_mode)
    || (podium.includes(a.id) ? podium.indexOf(a.id) : Infinity) - (podium.includes(b.id) ? podium.indexOf(b.id) : Infinity) || 0)
  const stats = new Map(totals.map((r) => [r.id, r])), order = new Map(totals.map((r, i) => [r.id, i]))
  let rank = 0
  return [...teams].sort((a, b) => (a.status === 'withdrawn') - (b.status === 'withdrawn')
    || (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || a.team_name.localeCompare(b.team_name))
    .map((team) => ({ team, rank: team.status === 'withdrawn' ? null : ++rank, played: stats.get(team.id)?.played ?? 0,
      points: stats.get(team.id)?.points ?? 0, kills: stats.get(team.id)?.kills ?? 0, wins: stats.get(team.id)?.wins ?? 0, losses: 0, diff: 0 }))
}
