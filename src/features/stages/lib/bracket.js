// Generación de grupos y llaves. Solo lógica pura (sin Supabase).

export function shuffle(items) {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1)
    crypto.getRandomValues(buf)
    const j = buf[0] % (i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Reparte equipos barajados en N grupos de forma pareja.
export function drawGroups(teamIds, groupCount) {
  const groups = Array.from({ length: groupCount }, () => [])
  shuffle(teamIds).forEach((id, i) => groups[i % groupCount].push(id))
  return groups
}

// Round-robin (método del círculo). Devuelve [{round, a, b}].
export function roundRobin(teamIds) {
  const teams = [...teamIds]
  if (teams.length % 2) teams.push(null)
  const n = teams.length
  const out = []
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = teams[i]
      const b = teams[n - 1 - i]
      if (a && b) out.push({ round: r + 1, a, b })
    }
    teams.splice(1, 0, teams.pop())
  }
  return out
}

// Cantidad de cruces por ronda para una llave cuya 1.ª ronda tiene `firstRoundCount` cruces.
// Ej.: 7 -> [7, 4, 2, 1], 6 -> [6, 3, 2, 1], 8 -> [8, 4, 2, 1].
export function bracketRoundCounts(firstRoundCount) {
  const counts = []
  let c = Math.max(1, Math.floor(Number(firstRoundCount) || 0))
  while (true) {
    counts.push(c)
    if (c <= 1) break
    c = Math.ceil(c / 2)
  }
  return counts
}

// Arma la 1.ª ronda con el formato natural: floor(n/2) cruces normales y, si sobra 1 equipo,
// ese 1 equipo pasa directo a la siguiente ronda (sin crear cruces vacíos ni múltiples byes).
// Cuando la 1.ª ronda tiene cantidad impar de filas (ej.: 13 equipos -> 7 filas), el Bye se ubica
// emparejado con un cruce real para que ese equipo sí juegue en la 2.ª ronda y nadie tenga doble Bye.
export function buildRound1Pairs(items) {
  const n = items.length
  if (n < 2) return []
  const k1 = Math.ceil(n / 2)
  if (n % 2 === 0) {
    return Array.from({ length: k1 }, (_, i) => [items[i * 2], items[i * 2 + 1]])
  }
  const byePos = k1 % 2 === 1 ? k1 - 2 : k1 - 1
  const byeItem = items[n - 1]
  const pairs = []
  let idx = 0
  for (let p = 0; p < k1; p++) {
    if (p === byePos) pairs.push([byeItem, null])
    else {
      pairs.push([items[idx], items[idx + 1]])
      idx += 2
    }
  }
  return pairs
}

// Eliminación simple natural: floor(n/2) cruces en 1.ª ronda + 1 equipo pasa directo si n es impar.
// Con `thirdPlace: true` y semifinales reales, agrega el cruce por el 3.º puesto (`round: 0, position: 0`).
// Devuelve matches [{round, position, a, b, winner, status}].
export function singleElimination(teamIds, shuffled = true, { thirdPlace = false } = {}) {
  const teams = shuffled ? shuffle(teamIds) : [...teamIds]
  if (teams.length < 2) return []
  const r1Pairs = buildRound1Pairs(teams)
  const counts = bracketRoundCounts(r1Pairs.length)
  const raw = []
  for (let r = 1; r <= counts.length; r++) {
    for (let p = 0; p < counts[r - 1]; p++) {
      raw.push({
        id: `${r}-${p}`,
        round: r,
        position: p,
        team_a: r === 1 ? r1Pairs[p][0] : null,
        team_b: r === 1 ? r1Pairs[p][1] : null,
        score_a: null,
        score_b: null,
        winner_id: null,
        status: 'scheduled',
      })
    }
  }
  const settled = settleBracket(raw)
  if (thirdPlace && hasPlayableSemis(settled)) {
    settled.push({
      id: '0-0',
      round: 0,
      position: 0,
      team_a: null,
      team_b: null,
      score_a: null,
      score_b: null,
      winner_id: null,
      status: 'scheduled',
    })
  }
  return settleBracket(settled).map((m) => ({
    round: m.round,
    position: m.position,
    a: m.team_a,
    b: m.team_b,
    winner: m.winner_id,
    status: m.status,
  }))
}

// Coloca el ganador de `match` en su slot de la ronda siguiente (mutando la lista).
export function advance(matches, match) {
  const next = matches.find((m) => m.round === match.round + 1 && m.position === Math.floor(match.position / 2))
  if (!next) return null
  if (match.position % 2 === 0) next.a = match.winner
  else next.b = match.winner
  return next
}

// Partido por el 3.º puesto: vive en la misma fase con `round === 0` para no alterar las rondas principales (1..N).
export const isThirdPlace = (m) => Boolean(m) && m.round === 0

export function loserOf(match) {
  if (!match || match.status !== 'completed' || !match.team_a || !match.team_b || !match.winner_id) return null
  if (match.winner_id === match.team_a) return match.team_b
  if (match.winner_id === match.team_b) return match.team_a
  return null
}

// Orden consistente de cruces: rondas 1..N por posición y al final el partido por el 3.º puesto.
export function compareMatches(a, b) {
  const ra = isThirdPlace(a) ? Infinity : a.round
  const rb = isThirdPlace(b) ? Infinity : b.round
  return ra - rb || a.position - b.position
}

export function totalRounds(matches) {
  return matches.reduce((max, m) => (isThirdPlace(m) ? max : Math.max(max, m.round)), 0)
}

export function roundName(round, total) {
  if (round === 0) return '3.º puesto'
  const fromEnd = total - round
  if (fromEnd === 0) return 'Final'
  if (fromEnd === 1) return 'Semifinal'
  if (fromEnd === 2) return 'Cuartos de final'
  return `Ronda ${round}`
}

// Tabla de posiciones de un grupo. 3 pts por victoria.
export function groupStandings(teamIds, matches) {
  const rows = new Map(teamIds.map((id) => [id, { id, played: 0, wins: 0, losses: 0, diff: 0, points: 0 }]))
  for (const m of matches) {
    if (m.status !== 'completed') continue
    const a = rows.get(m.team_a)
    const b = rows.get(m.team_b)
    if (!a || !b) continue
    a.played++; b.played++
    a.diff += (m.score_a ?? 0) - (m.score_b ?? 0)
    b.diff += (m.score_b ?? 0) - (m.score_a ?? 0)
    const winner = m.winner_id === m.team_a ? a : b
    const loser = winner === a ? b : a
    winner.wins++; winner.points += 3
    loser.losses++
  }
  return [...rows.values()].sort((x, y) => y.points - x.points || y.diff - x.diff)
}

// Reglamento de Free Fire: 1.º 12 pts, 2.º 9, 3.º 8, … 9.º 2 y del 10.º al 12.º 1 pt; +1 por kill.
export const DEFAULT_PLACEMENT_POINTS = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0]

export function brPoints(placement, kills, config) {
  const table = config?.placement_points ?? DEFAULT_PLACEMENT_POINTS
  const killPts = config?.kill_points ?? 1
  return (table[placement - 1] ?? 0) + kills * killPts
}

// Cruce sin rival (bye): tiene un solo equipo, que pasa solo a la siguiente ronda.
export const isBye = (m) => m.status === 'completed' && Boolean(m.winner_id) && !m.team_a !== !m.team_b
// Cruce sin ningún equipo (los dos lados vacíos): no se juega y no manda a nadie a la siguiente ronda.
export const isDead = (m) => m.status === 'completed' && !m.winner_id && !m.team_a && !m.team_b

function sideDead(match, side, matches) {
  if (match.round === 1) return side === 'a' ? !match.team_a : !match.team_b
  const feeder = matches.find((m) => m.round === match.round - 1 && m.position === match.position * 2 + (side === 'a' ? 0 : 1))
  return !feeder || isDead(feeder)
}

// Cruce de ronda 2+ que solo recibe un alimentador activo (el otro lado no existe o está vacío):
// nunca se juega como partido, su ganador pasa directo a la ronda siguiente apenas se defina.
export function isPassThrough(match, matches) {
  if (isThirdPlace(match) || match.round <= 1 || isBye(match) || isDead(match)) return false
  if (match.score_a !== null && match.score_a !== undefined) return false
  return sideDead(match, 'a', matches) !== sideDead(match, 'b', matches)
}

// Solo tiene sentido un partido por el 3.º puesto si existen dos semifinales reales (con dos perdedores).
export function hasPlayableSemis(matches) {
  const total = totalRounds(matches)
  if (total < 2) return false
  const semiA = matches.find((m) => m.round === total - 1 && m.position === 0)
  const semiB = matches.find((m) => m.round === total - 1 && m.position === 1)
  if (!semiA || !semiB) return false
  return !isDead(semiA) && !isBye(semiA) && !isPassThrough(semiA, matches)
    && !isDead(semiB) && !isBye(semiB) && !isPassThrough(semiB, matches)
}

// Numera los cruces reales (sin byes, vacíos ni pases directos) por ronda y posición: M1, M2…
// El partido por el 3.º puesto se numera al final para no desplazar la numeración existente.
export function numberMatches(matches) {
  const map = new Map()
  let n = 0
  ;[...matches].sort(compareMatches).forEach((m) => {
    if (!isBye(m) && !isDead(m) && !isPassThrough(m, matches)) map.set(m.id, ++n)
  })
  return map
}

// Texto de un cupo vacío: "Ganador M3" (o "Perdedor M3" en el 3.º puesto), "Sin rival" o "Por definir".
export function pendingLabel(match, side, matches, numbers) {
  if (isThirdPlace(match)) {
    const total = totalRounds(matches)
    const semi = matches.find((m) => m.round === total - 1 && m.position === (side === 'a' ? 0 : 1))
    if (!semi || isDead(semi) || isBye(semi) || isPassThrough(semi, matches)) return 'Por definir'
    const n = numbers.get(semi.id)
    return n ? `Perdedor M${n}` : 'Por definir'
  }
  if (match.round === 1) return 'Por definir'
  const feeder = matches.find((m) => m.round === match.round - 1 && m.position === match.position * 2 + (side === 'a' ? 0 : 1))
  if (!feeder || isDead(feeder)) return 'Sin rival'
  if (isPassThrough(feeder, matches)) {
    const liveSide = sideDead(feeder, 'a', matches) ? 'b' : 'a'
    return pendingLabel(feeder, liveSide, matches, numbers)
  }
  const n = numbers.get(feeder.id)
  return n ? `Ganador M${n}` : 'Por definir'
}

// Etiqueta del único equipo/ganador esperado en un cruce de pase directo.
export function passThroughLabel(match, matches, numbers) {
  const liveSide = sideDead(match, 'a', matches) ? 'b' : 'a'
  return pendingLabel(match, liveSide, matches, numbers)
}

// Formato sugerido por ronda: las primeras a BO1 y las últimas (semifinal y final) a BO3.
export const defaultRoundBo = (index, rounds) => (index >= rounds - 2 && rounds >= 2 ? 3 : rounds === 1 ? 3 : 1)

// Vista previa de lo que generaría una fase con `n` equipos (sin crear nada).
export function previewStage(type, n, config, names = null) {
  if (type === 'groups') {
    const g = Math.max(1, Math.floor(Number(config.groups) || 1))
    const sizes = Array.from({ length: g }, (_, i) => Math.floor(n / g) + (i < n % g ? 1 : 0))
    const matches = sizes.reduce((sum, s) => sum + (s * (s - 1)) / 2, 0)
    const qualify = Math.max(1, Math.floor(Number(config.qualify_per_group) || 0))
    const advancing = sizes.reduce((sum, s) => sum + Math.min(qualify, s), 0)
    return { kind: 'groups', sizes, matches, qualify, advancing, valid: n >= 2 && g <= Math.floor(n / 2) }
  }
  if (type === 'single_elim') {
    if (n < 2) return { kind: 'single_elim', valid: false }
    const ids = Array.from({ length: n }, (_, i) => `t-${i + 1}`)
    const labelOf = new Map(ids.map((id, i) => [id, names?.[i] ?? `Equipo ${i + 1}`]))
    const r1Pairs = buildRound1Pairs(ids)
    const counts = bracketRoundCounts(r1Pairs.length)
    const raw = []
    for (let r = 1; r <= counts.length; r++) {
      for (let p = 0; p < counts[r - 1]; p++) {
        raw.push({
          id: `${r}-${p}`,
          round: r,
          position: p,
          team_a: r === 1 ? r1Pairs[p][0] : null,
          team_b: r === 1 ? r1Pairs[p][1] : null,
          score_a: null,
          score_b: null,
          winner_id: null,
          status: 'scheduled',
        })
      }
    }
    const settledMain = settleBracket(raw)
    const canThirdPlace = hasPlayableSemis(settledMain)
    const settled = config?.third_place && canThirdPlace
      ? settleBracket([...settledMain, { id: '0-0', round: 0, position: 0, team_a: null, team_b: null, score_a: null, score_b: null, winner_id: null, status: 'scheduled' }])
      : settledMain
    const numbers = numberMatches(settled)
    const columns = counts.map((_, idx) => {
      const r = idx + 1
      const boxes = settled
        .filter((m) => m.round === r)
        .sort((a, b) => a.position - b.position)
        .map((m) => {
          const bye = isBye(m)
          const pass = isPassThrough(m, settled)
          if (bye) {
            return { key: m.id, bye: true, passThrough: false, number: null, a: labelOf.get(m.team_a ?? m.team_b), b: 'Pasa directo' }
          }
          if (pass) {
            return { key: m.id, bye: true, passThrough: true, number: null, a: passThroughLabel(m, settled, numbers), b: 'Pasa directo' }
          }
          return {
            key: m.id,
            bye: false,
            passThrough: false,
            number: numbers.get(m.id) ?? null,
            a: m.team_a ? labelOf.get(m.team_a) : pendingLabel(m, 'a', settled, numbers),
            b: m.team_b ? labelOf.get(m.team_b) : pendingLabel(m, 'b', settled, numbers),
          }
        })
      return { round: r, boxes }
    })
    const thirdMatch = settled.find(isThirdPlace)
    const thirdPlace = thirdMatch ? {
      key: thirdMatch.id,
      bye: false,
      passThrough: false,
      number: numbers.get(thirdMatch.id) ?? null,
      a: pendingLabel(thirdMatch, 'a', settled, numbers),
      b: pendingLabel(thirdMatch, 'b', settled, numbers),
    } : null
    return { kind: 'single_elim', size: n, r1Matches: Math.floor(n / 2), byes: n % 2, rounds: counts.length, columns, canThirdPlace, thirdPlace, matches: numbers.size, valid: true }
  }
  const lobbies = Math.floor(Number(config.lobbies) || 0)
  return { kind: 'battle_royale', lobbies, valid: n >= 2 && lobbies >= 1 && lobbies <= 20 }
}

// Clasificados de una fase de grupos: los `perGroup` mejores de cada grupo (puntos, luego diferencia).
// `tie` marca a quienes empatan en el corte para que el organizador decida a mano.
export function groupQualifiers(groups, groupTeams, matches, perGroup) {
  const out = []
  for (const g of groups) {
    const ids = groupTeams.filter((x) => x.group_id === g.id).map((x) => x.registration_id)
    const rows = groupStandings(ids, matches.filter((m) => m.group_id === g.id))
    const cut = rows[perGroup - 1]
    const after = rows[perGroup]
    const tie = Boolean(cut && after && cut.points === after.points && cut.diff === after.diff)
    rows.forEach((r, i) => out.push({
      id: r.id, group: g.name, rank: i + 1, points: r.points, diff: r.diff,
      qualified: i < perGroup, tie: tie && (i === perGroup - 1 || i === perGroup),
    }))
  }
  return out
}

// Orden de siembra para la llave: empareja mejores contra peores puestos evitando
// en lo posible que en la primera ronda se enfrenten dos equipos del mismo grupo.
// Si es impar, el mejor clasificado queda al final (posición del pase directo).
export function crossSeed(entries) {
  const list = [...entries].sort((a, b) => a.rank - b.rank || a.group.localeCompare(b.group))
  const n = list.length
  if (n < 3) return list.map((e) => e.id)
  const bye = n % 2 === 1 ? list.shift() : null
  const half = list.length / 2
  const pairs = Array.from({ length: half }, (_, i) => [list[i], list[list.length - 1 - i]])
  const clash = (a, b) => Boolean(a && b && a.group === b.group)
  for (let i = 0; i < pairs.length; i++) {
    if (!clash(pairs[i][0], pairs[i][1])) continue
    for (let j = 0; j < pairs.length; j++) {
      if (i === j) continue
      if (!clash(pairs[i][0], pairs[j][1]) && !clash(pairs[j][0], pairs[i][1])) {
        ;[pairs[i][1], pairs[j][1]] = [pairs[j][1], pairs[i][1]]
        break
      }
    }
  }
  const ordered = pairs.flatMap(([a, b]) => [a.id, b.id])
  if (bye) ordered.push(bye.id)
  return ordered
}

// Máximo de clasificados por grupo que tiene sentido: uno menos que el grupo más pequeño (mínimo 1).
export const maxQualify = (n, groups) => Math.max(1, Math.floor(n / Math.max(1, groups)) - 1)

// "Clasifica el primero de cada grupo" / "Clasifican los 2 primeros de cada grupo".
export const qualifyText = (n) => (n === 1 ? 'Clasifica el primero de cada grupo' : `Clasifican los ${n} primeros de cada grupo`)

// Acomoda la llave tras un cambio (emparejamientos o un resultado): pasa a cada cruce los ganadores de
// los anteriores y resuelve solo los byes en cadena. Un cruce con un equipo y el otro lado sin rival pasa
// directo; uno con los dos lados vacíos queda "sin equipos". Los cruces ya jugados (con marcador) no se tocan.
export function settleBracket(matches) {
  const list = matches.map((m) => ({ ...m }))
  const at = (round, position) => list.find((m) => m.round === round && m.position === position)
  const total = totalRounds(list)
  for (let r = 1; r <= total; r++) {
    for (const m of list.filter((x) => x.round === r).sort((a, b) => a.position - b.position)) {
      let deadA
      let deadB
      if (r === 1) {
        deadA = !m.team_a
        deadB = !m.team_b
      } else {
        const fa = at(r - 1, m.position * 2)
        const fb = at(r - 1, m.position * 2 + 1)
        m.team_a = fa?.winner_id ?? null
        m.team_b = fb?.winner_id ?? null
        deadA = !fa || isDead(fa)
        deadB = !fb || isDead(fb)
      }
      if (m.score_a !== null && m.score_a !== undefined) continue // ya jugado
      const hasA = Boolean(m.team_a)
      const hasB = Boolean(m.team_b)
      m.score_a = null
      m.score_b = null
      m.winner_id = null
      m.status = 'scheduled'
      if (!hasA && !hasB) {
        if (deadA && deadB) m.status = 'completed'
      } else if (hasA !== hasB && (hasA ? deadB : deadA)) {
        m.status = 'completed'
        m.winner_id = m.team_a ?? m.team_b
      }
    }
  }
  const third = list.find(isThirdPlace)
  if (third) {
    const semiA = at(total - 1, 0)
    const semiB = at(total - 1, 1)
    third.team_a = loserOf(semiA)
    third.team_b = loserOf(semiB)
    if (third.score_a === null || third.score_a === undefined) {
      third.score_a = null
      third.score_b = null
      third.winner_id = null
      third.status = 'scheduled'
    }
  }
  return list
}

// Llave "en borrador" mientras se editan los emparejamientos (incluyendo agregar o quitar cruces):
// recibe `pairs` = [{ id?, a, b }, …] (o un arreglo plano [a0, b0, a1, b1, …]) para la 1.ª ronda,
// reconstruye las rondas siguientes preservando los IDs existentes y recalcula todo en cadena.
export function draftBracket(matches, pairsOrSlots, config = {}) {
  const blank = { status: 'scheduled', winner_id: null, score_a: null, score_b: null }
  const r1Existing = matches.filter((m) => m.round === 1).sort((a, b) => a.position - b.position)
  const pairs = Array.isArray(pairsOrSlots) && pairsOrSlots.length > 0 && typeof pairsOrSlots[0] === 'object' && pairsOrSlots[0] !== null && ('a' in pairsOrSlots[0] || 'b' in pairsOrSlots[0])
    ? pairsOrSlots
    : Array.from({ length: Math.max(1, Math.ceil((pairsOrSlots?.length ?? 0) / 2)) }, (_, i) => ({
      id: r1Existing[i]?.id ?? null,
      a: pairsOrSlots?.[i * 2] ?? null,
      b: pairsOrSlots?.[i * 2 + 1] ?? null,
    }))
  const counts = bracketRoundCounts(Math.max(1, pairs.length))
  const byId = new Map(matches.map((m) => [m.id, m]))
  const upperByPos = new Map(matches.filter((m) => m.round > 1).map((m) => [`${m.round}-${m.position}`, m]))
  const existingThird = matches.find(isThirdPlace)
  const stageId = matches[0]?.stage_id
  const boFor = (roundIndex) => {
    const fromConfig = Number(config?.best_of_by_round?.[roundIndex])
    if (fromConfig === 1 || fromConfig === 3 || fromConfig === 5) return fromConfig
    const fromExisting = matches.find((m) => m.round === roundIndex + 1)?.best_of
    if (fromExisting === 1 || fromExisting === 3 || fromExisting === 5) return fromExisting
    const fallback = Number(config?.best_of)
    if (fallback === 1 || fallback === 3 || fallback === 5) return fallback
    return defaultRoundBo(roundIndex, counts.length)
  }

  const next = []
  pairs.forEach((pair, p) => {
    const existing = pair.id ? byId.get(pair.id) : null
    next.push(existing
      ? { ...existing, ...blank, round: 1, position: p, team_a: pair.a ?? null, team_b: pair.b ?? null }
      : { id: `draft-1-${p}`, _new: true, stage_id: stageId, round: 1, position: p, team_a: pair.a ?? null, team_b: pair.b ?? null, best_of: boFor(0), ...blank })
  })
  for (let r = 2; r <= counts.length; r++) {
    for (let p = 0; p < counts[r - 1]; p++) {
      const existing = upperByPos.get(`${r}-${p}`)
      next.push(existing
        ? { ...existing, ...blank, round: r, position: p, team_a: null, team_b: null }
        : { id: `draft-${r}-${p}`, _new: true, stage_id: stageId, round: r, position: p, team_a: null, team_b: null, best_of: boFor(r - 1), ...blank })
    }
  }
  const settledMain = settleBracket(next)
  if ((existingThird || config?.third_place) && hasPlayableSemis(settledMain)) {
    const thirdBo = [1, 3, 5].includes(Number(config?.best_of_third_place))
      ? Number(config.best_of_third_place)
      : existingThird?.best_of ?? boFor(counts.length - 1)
    settledMain.push(existingThird
      ? { ...existingThird, ...blank, round: 0, position: 0, team_a: null, team_b: null }
      : { id: 'draft-0-0', _new: true, stage_id: stageId, round: 0, position: 0, team_a: null, team_b: null, best_of: thirdBo, ...blank })
    return settleBracket(settledMain)
  }
  return settledMain
}

// Una sala de Free Fire admite hasta 12 escuadras. Con más equipos hacen falta varias salas.
export const ROOM_SIZE = 12
export const roomsNeeded = (teamCount) => Math.max(1, Math.ceil(teamCount / ROOM_SIZE))

// Reparte equipos al azar y por igual en `rooms` salas: { id: sala }.
export function distributeRooms(ids, rooms) {
  const out = {}
  shuffle(ids).forEach((id, i) => { out[id] = (i % rooms) + 1 })
  return out
}

// Número fijo de cada equipo dentro de su sala (1…12): es su identificación y no cambia con la clasificación.
// Conserva los guardados (válidos y sin repetir) y asigna a los demás el menor número libre, por orden alfabético.
export function resolveSlots(teams, roomOf, slotOf = {}) {
  const out = {}
  const byRoom = new Map()
  teams.forEach((t) => {
    const room = roomOf(t.id)
    if (!byRoom.has(room)) byRoom.set(room, [])
    byRoom.get(room).push(t)
  })
  for (const list of byRoom.values()) {
    const withSlot = []
    const withoutSlot = []
    list.forEach((t) => {
      const s = slotOf?.[t.id]
      if (Number.isInteger(s) && s >= 1) withSlot.push({ team: t, slot: s })
      else withoutSlot.push(t)
    })
    withSlot.sort((a, b) => a.slot - b.slot || (a.team.team_name || '').localeCompare(b.team.team_name || ''))
    withoutSlot.sort((a, b) => (a.team_name || '').localeCompare(b.team_name || ''))
    const ordered = [...withSlot.map((w) => w.team), ...withoutSlot]
    ordered.forEach((t, i) => { out[t.id] = Math.min(i + 1, ROOM_SIZE) })
  }
  return out
}

// Reparte `total` equipos en `rooms` salas lo más parejo posible: [12, 12], [9, 8, 8]…
export const equalSizes = (total, rooms) => Array.from({ length: rooms }, (_, i) => Math.floor(total / rooms) + (i < total % rooms ? 1 : 0))

// Reparte al azar los equipos en salas con los tamaños dados: { id: sala }.
export function distributeBySizes(ids, sizes) {
  const out = {}
  const shuffled = shuffle(ids)
  let at = 0
  sizes.forEach((size, i) => { shuffled.slice(at, at + size).forEach((id) => { out[id] = i + 1 }); at += size })
  return out
}
