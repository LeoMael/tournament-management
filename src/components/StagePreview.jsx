import { previewStage, qualifyText, roundName } from '../lib/bracket'
import BracketView from './BracketView'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

function Tile({ label, value }) {
  return (
    <div className="pv-tile">
      <strong>{value}</strong>
      <small>{label}</small>
    </div>
  )
}

function Groups({ sizes, qualify, label = 'Grupo' }) {
  return (
    <div className="pv-groups">
      {sizes.map((size, i) => (
        <div className="pv-group" key={i}>
          <header><b>{label} {label === 'Sala' ? i + 1 : String.fromCharCode(65 + i)}</b><span>{plural(size, 'equipo', 'equipos')}</span></header>
          <div className="pv-slots" aria-hidden="true">{Array.from({ length: size }, (_, k) => <i key={k} className={k < qualify ? 'pv-slot--q' : 'pv-slot--out'} />)}</div>
        </div>
      ))}
    </div>
  )
}

// Llave de ejemplo con las mismas conexiones que la real: Equipo 1…N, Pasa directo, "Ganador Mx" y 3.º puesto.
function PreviewBracket({ p, roundBo, thirdBo }) {
  const rounds = p.columns.map((c) => ({ round: c.round, name: roundName(c.round, p.rounds), matches: c.boxes }))
  const slot = (name) => `bm-team bm-team--static ${name === 'Bye' || name === 'Pasa directo' ? 'bm-team--bye' : (name.startsWith('Ganador') || name.startsWith('Perdedor')) ? 'bm-team--empty' : ''}`
  const renderBox = (m) => (
    <div className={`bm bm--static ${m.bye ? 'bm--bye' : ''}`}>
      <div className="bm-head"><span className="bm-num">{m.passThrough ? 'Pasa directo' : m.bye ? 'Bye' : `M${m.number}`}</span></div>
      <div className={slot(m.a)}><span className="bm-name">{m.a}</span></div>
      <div className={slot(m.b)}><span className="bm-name">{m.b}</span></div>
    </div>
  )
  return (
    <div className="pv-bracket-box">
      <BracketView compact rounds={rounds}
        thirdPlace={p.thirdPlace}
        renderHeaderExtra={(round) => <span className="bm-bo">BO{roundBo?.[round.round - 1] ?? 1}</span>}
        renderThirdPlaceHeaderExtra={() => <span className="bm-bo">BO{thirdBo ?? roundBo?.at(-1) ?? 3}</span>}
        renderMatch={renderBox} />
    </div>
  )
}

// Resumen visual de lo que se va a generar: cifras clave + un esquema (grupos, llave o salas).
export default function StagePreview({ type, total, config, roundBo, thirdBo = null, names = null, roomSizes = null }) {
  const p = previewStage(type, total, config, names)
  let tiles
  let caption
  if (p.kind === 'groups') {
    tiles = [['Equipos', total], ['Grupos', p.sizes.length], ['Partidos', p.matches], ['Pasan a la siguiente', p.advancing]]
    caption = p.valid ? `${qualifyText(p.qualify)} (cuadros de color). Todos juegan contra todos en su grupo.` : total < 2 ? 'Necesitas al menos 2 equipos aprobados.' : `Con ${total} equipos puedes hacer de 1 a ${Math.floor(total / 2)} grupos.`
  } else if (p.kind === 'single_elim') {
    tiles = [['Equipos', total], ['Cruces R1', p.valid ? p.r1Matches : '—'], ['Rondas', p.valid ? p.rounds : '—'], ['Partidos', p.valid ? p.matches : '—']]
    const thirdNote = p.thirdPlace ? ' Incluye partido por el 3.º puesto.' : ''
    if (!p.valid) caption = 'Necesitas al menos 2 equipos aprobados.'
    else if (p.byes) caption = `${plural(p.r1Matches, 'cruce', 'cruces')} en la 1.ª ronda y 1 equipo pasa directo a la siguiente ronda.${thirdNote} Luego puedes editar, agregar o quitar cruces.`
    else caption = `${plural(p.r1Matches, 'cruce', 'cruces')} en la 1.ª ronda.${thirdNote} Luego puedes editar, agregar o quitar cruces.`
  } else {
    tiles = [['Equipos', total], ['Grupos', roomSizes?.length ?? 1], ['Partidas', p.lobbies || '—']]
    caption = p.valid ? (roomSizes?.length > 1 ? 'Cada grupo juega por separado y tiene su propia tabla.' : 'Todos los equipos juegan todas las partidas.') : total < 2 ? 'Necesitas al menos 2 equipos aprobados.' : 'Cantidad de partidas inválida (1–20).'
  }
  return (
    <section className={`pv ${p.valid ? '' : 'pv--invalid'} ${p.kind === 'battle_royale' ? 'pv--br' : ''}`} aria-label="Vista previa de la fase" aria-live="polite">
      <div className="pv-tiles">{tiles.map(([label, value]) => <Tile key={label} label={label} value={value} />)}</div>
      {p.valid && p.kind === 'groups' && <Groups sizes={p.sizes} qualify={p.qualify} />}
      {p.valid && p.kind === 'single_elim' && <PreviewBracket p={p} roundBo={roundBo} thirdBo={thirdBo} />}
      {p.valid && p.kind === 'battle_royale' && (
        <div className="pv-lobbies" aria-hidden="true">{Array.from({ length: p.lobbies }, (_, i) => <span key={i} title={`Partida ${i + 1}`}>P{i + 1}</span>)}</div>
      )}
      {caption && <p className={`pv-caption ${p.valid ? '' : 'pv-caption--warn'}`}>{caption}</p>}
    </section>
  )
}
