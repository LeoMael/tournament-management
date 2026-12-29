import { useState } from 'react'
import { MAX_ROUNDS, formatLabel } from './lib/prepareRules'

const MODES = [
  { key: 'direct', name: 'Torneo directo', text: 'Todos juegan juntos y ganan los que sumen más puntos. No hay final.', detail: 'Tú eliges cuántas partidas' },
  { key: 'qualifier', name: 'Clasificatoria y Gran Final', text: 'Primero la clasificatoria y los mejores pasan a la final.', detail: '2 partidas y después 3 de la final' },
]

// Escribe en el editor las líneas de las bases que dependen del formato. No guarda nada: eso lo decide el organizador.
export default function PrepareRules({ current, onPrepare, onUndo, onPdfChange, result, busy }) {
  const [mode, setMode] = useState(current?.mode ?? 'direct')
  const [rounds, setRounds] = useState(current?.mode === 'direct' ? current.rounds : 2)
  return (
    <section className="card">
      <h2>Preparar bases</h2>
      <p className="card-sub">Elige cómo se jugará y el panel escribe las reglas de ese formato. El resto de tus bases no cambia.{current && <> Hoy dicen: <strong>{formatLabel(current)}</strong>.</>}</p>
      <div className="br-modes" role="group" aria-label="Formato del torneo">
        {MODES.map(({ key, name, text, detail }) => (
          <button type="button" className="br-mode" key={key} aria-pressed={mode === key} disabled={busy} onClick={() => setMode(key)}>
            <strong>{name}</strong><span>{text}</span><small>{detail}</small>
          </button>
        ))}
      </div>
      <div className="prepare-rules">
        {mode === 'direct' && <label className="field"><span>N.º de partidas</span>
          <select value={rounds} disabled={busy} onChange={(e) => setRounds(Number(e.target.value))}>
            {Array.from({ length: MAX_ROUNDS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} {n === 1 ? 'partida' : 'partidas'}</option>)}
          </select>
        </label>}
        <button type="button" className="btn" disabled={busy} onClick={() => onPrepare({ mode, rounds })}>Preparar bases</button>
      </div>
      {result && <div className="prepare-rules__result" role="status">
        {result.changed.length === 0
          ? <p>Los textos ya estaban escritos para este formato.</p>
          : <>
            <p><strong>Listo, todavía sin guardar.</strong> Estas líneas son nuevas. Léelas y toca «Guardar reglamento».</p>
            <ul>{result.changed.map((line) => <li key={line}>{line}</li>)}</ul>
            <button type="button" className="btn btn--sm btn--ghost" disabled={busy} onClick={onUndo}>Deshacer</button>
          </>}
        {result.pdf.error
          ? <p className="pv-caption pv-caption--warn" role="alert">No se pudo armar el PDF: {result.pdf.error}. Al guardar solo cambian los textos.</p>
          : result.pdf.url
            ? <p className="prepare-rules__pdf">
              <label className="check"><input type="checkbox" checked={result.pdf.publish} disabled={busy} onChange={(e) => onPdfChange(e.target.checked)} />Al guardar, publicar también el PDF</label>
              <a href={result.pdf.url} target="_blank" rel="noopener noreferrer">Ver el PDF ↗</a>
            </p>
            : <p className="hint">Armando el PDF…</p>}
        {result.review.length > 0 && <>
          <p><strong>Revisa también estas líneas:</strong> parecen hablar del otro formato.</p>
          <ul>{result.review.map((line) => <li key={line}>{line}</li>)}</ul>
        </>}
      </div>}
      <p className="hint">Con «Guardar reglamento» se publican los textos y el PDF. Al crear la fase, «Nueva fase» trae puesto este mismo formato.</p>
    </section>
  )
}
