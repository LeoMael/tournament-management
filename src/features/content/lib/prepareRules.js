// Adapta las bases de Free Fire al formato del torneo. Solo cambia las líneas que dependen del formato
// (cada una empieza con su tema: «Gran Final: …»); el resto de las bases queda como lo escribió el organizador.
const NUMBERS = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez']
export const MAX_ROUNDS = NUMBERS.length - 1

function directTexts(rounds) {
  const one = rounds === 1
  const games = `${NUMBERS[rounds]} (${rounds}) ${one ? 'partida' : 'partidas'}`
  const inGames = one ? '' : ` en las ${rounds} partidas`
  return {
    highlight: `Torneo directo a ${rounds} ${one ? 'partida' : 'partidas'} en una sola sala, sin Gran Final.`,
    format: [
      `Torneo directo: Todas las escuadras juegan juntas en una sola sala y disputan ${games}. No hay ronda clasificatoria ni Gran Final.`,
      `Clasificación definitiva: ${one ? 'Los puntos de esa partida definen' : `Se suman los puntos de las ${games}. La tabla acumulada define`} los puestos y el podio.`,
    ],
    quota: ['Cupo máximo: 12 escuadras en una única sala.'],
    score: [`Puntaje acumulado: Suma de puntos por posición más eliminaciones ${one ? 'de la partida' : `de las ${games} del torneo`}.`],
    tie: [
      `Desempate: 1.º Criterio: Mayor cantidad de Booyahs${inGames} | 2.º Criterio: Mayor cantidad de kills${inGames} | 3.º Criterio: Mejor posición en la ${one ? 'partida' : 'última partida'}.`,
      'Empate excepcional: Si el empate continúa y afecta un puesto premiado, se jugará una partida adicional solo entre esos equipos.',
    ],
    podium: ['Podio premiado: Se premiará a las escuadras que alcancen el 1.º Lugar (Campeón), 2.º Lugar (Subcampeón) y 3.º Lugar (Tercer Puesto) en la clasificación definitiva.'],
  }
}

const QUALIFIER_TEXTS = {
  highlight: 'Clasificatorias a 2 partidas por sala y Gran Final a 3 partidas en mapas rotativos.',
  format: [
    'Ronda clasificatoria: Se disputa en 2 salas de hasta 12 escuadras cada una. Cada sala juega dos (2) partidas clasificatorias.',
    'Clasificados a la final: Clasifican a la Gran Final únicamente los seis (6) mejores equipos con mayor puntaje acumulado de cada sala (máximo 12 finalistas).',
    'Gran Final: Se disputa a tres (3) partidas en mapas rotativos. Todos los clasificados inician desde cero (0) puntos; los puntos de clasificatorias no se trasladan.',
  ],
  quota: ['Cupo inicial: 24 escuadras distribuidas en 2 salas de 12 equipos (ampliable por la organización manteniendo máximo 12 escuadras en la Gran Final).'],
  score: ['Puntaje acumulado: Suma de puntos por posición más eliminaciones. En clasificatoria comprende sus dos (2) partidas; en la Gran Final comprende sus tres (3) partidas iniciando desde cero (0) puntos.'],
  tie: [
    'Desempate en clasificatoria: 1.º Criterio: Mayor cantidad de kills totales acumuladas en las 2 partidas | 2.º Criterio: Mejor posición de supervivencia en la 2.ª partida.',
    'Desempate en la Gran Final: 1.º Criterio: Mayor cantidad de Booyahs en la final | 2.º Criterio: Mayor cantidad de kills en la final | 3.º Criterio: Mejor posición en la 3.ª partida.',
  ],
  podium: ['Podio premiado: Se premiará a las escuadras que alcancen el 1.º Lugar (Campeón), 2.º Lugar (Subcampeón) y 3.º Lugar (Tercer Puesto) en la Gran Final.'],
}

// `topic` reconoce las líneas que se reemplazan; `section`, dónde van si las bases aún no las tienen.
const PARTS = [
  { key: 'format', topic: /^(ronda clasificatoria|clasificados a la final|gran final|torneo directo|clasificación definitiva):/i, section: /formato/i, title: 'Formato del Torneo y Mapas' },
  { key: 'quota', topic: /^cupo[^:]*:/i, section: /inscrip/i, title: 'Inscripciones y Requisitos' },
  { key: 'score', topic: /^puntaje acumulado:/i, section: /puntuaci/i, title: 'Sistema Oficial de Puntuación' },
  { key: 'tie', topic: /^((criterios de )?desempate[^:]*|empate excepcional):/i, section: /puntuaci/i, title: 'Sistema Oficial de Puntuación' },
  { key: 'podium', topic: /^podio premiado:/i, section: /premi/i, title: 'Premiación y Podio Oficial' },
]

// Con una sola partida no hay «siguiente partida» para quien llega tarde. Solo se toca si la línea sigue como en las bases.
const LATE = 'Responsabilidad de la escuadra: La partida inicia con los jugadores presentes al vencer la tolerancia.'
const LATE_MORE = `${LATE} Los ausentes pueden sumarse a la siguiente partida si llegan a tiempo.`

const linesOf = (row) => row.points.split('\n').map((line) => line.trim()).filter(Boolean)

// Formato que dicen unas bases ya escritas: { mode, rounds }, o null si no lo dicen. Así se elige una sola vez:
// «Nueva fase» lo trae puesto desde aquí. `lines` son todos los puntos del reglamento.
export function rulesFormat(lines) {
  const direct = lines.find((line) => /^torneo directo:/i.test(line.trim()))
  if (direct) {
    const rounds = Number(/\((\d+)\)\s+partidas?/i.exec(direct)?.[1])
    return rounds >= 1 && rounds <= MAX_ROUNDS ? { mode: 'direct', rounds } : null
  }
  return lines.some((line) => /^ronda clasificatoria:/i.test(line.trim())) ? { mode: 'qualifier', rounds: 2 } : null
}

export const formatLabel = ({ mode, rounds }) => mode === 'direct'
  ? `Torneo directo a ${rounds} ${rounds === 1 ? 'partida' : 'partidas'}` : 'Clasificatoria y Gran Final'

/**
 * @param rows secciones del editor: [{ title, highlight, points }] con un punto por línea
 * @param newRow crea una sección vacía cuando falta alguna
 * @returns { rows, changed, review }: las secciones nuevas, las líneas escritas y las que aún hablan del otro formato
 */
export function prepareRules(rows, { mode, rounds }, newRow = () => ({})) {
  const direct = mode === 'direct'
  if (direct && !(Number.isInteger(rounds) && rounds >= 1 && rounds <= MAX_ROUNDS)) throw new Error('Elige cuántas partidas tendrá el torneo.')
  const texts = direct ? directTexts(rounds) : QUALIFIER_TEXTS
  const before = new Set(rows.flatMap((row) => [row.highlight, ...linesOf(row)]))
  const next = rows.map((row) => ({ ...row, lines: linesOf(row) }))

  for (const { key, topic, section, title } of PARTS) {
    let target = next.find((row) => row.lines.some((line) => topic.test(line)))
    const at = target ? target.lines.findIndex((line) => topic.test(line)) : key === 'format' ? 0 : Infinity
    target ??= next.find((row) => section.test(row.title))
    if (!target) next.push(target = { ...newRow(), title, highlight: '', lines: [] })
    next.forEach((row) => { row.lines = row.lines.filter((line) => !topic.test(line)) })
    target.lines.splice(at, 0, ...texts[key])
    if (key === 'format') target.highlight = texts.highlight
  }

  const single = direct && rounds === 1
  next.forEach((row) => { row.lines = row.lines.map((line) => (line === LATE || line === LATE_MORE ? (single ? LATE : LATE_MORE) : line)) })

  const written = [texts.highlight, ...PARTS.flatMap(({ key }) => texts[key]), single ? LATE : LATE_MORE]
    .filter((line) => next.some((row) => row.highlight === line || row.lines.includes(line)))
  const other = single ? /clasificatoria|gran final|finalista|siguiente partida/i : direct ? /clasificatoria|gran final|finalista/i : /torneo directo/i
  return {
    rows: next.map(({ lines, ...row }) => ({ ...row, points: lines.join('\n') })),
    changed: written.filter((line) => !before.has(line)),
    review: next.flatMap((row) => [row.title, row.highlight, ...row.lines]).filter((line) => other.test(line) && !written.includes(line)),
  }
}
