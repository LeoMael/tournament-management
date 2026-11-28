// Llave de eliminación con conexiones: cada cruce se une con una línea al de la ronda siguiente.
// Soporta cualquier cantidad de cruces por ronda (incluso impares como 7 → 4 → 2 → 1) calculando
// el peso vertical de cada nodo según los cruces de la 1.ª ronda que lo alimentan.
// Solo dibuja la estructura; el contenido de cada cruce lo pinta `renderMatch`.
//   rounds: [{ round, name, matches: [{ key, … }] }]
export default function BracketView({ rounds, renderMatch, renderHeaderExtra, compact = false }) {
  const weightsByRound = []
  rounds.forEach((round, ri) => {
    if (ri === 0) {
      weightsByRound.push(round.matches.map(() => 1))
    } else {
      const prev = weightsByRound[ri - 1]
      weightsByRound.push(round.matches.map((_, i) => (prev[i * 2] ?? 0) + (prev[i * 2 + 1] ?? 0) || 1))
    }
  })

  return (
    <div className={`brv ${compact ? 'brv--compact' : ''}`}>
      {rounds.map((round, ri) => {
        const hasNext = ri < rounds.length - 1
        const weights = weightsByRound[ri]
        return (
          <div className="brv-round" key={round.round}>
            <header className="brv-head">
              <h4>{round.name}</h4>
              {renderHeaderExtra?.(round)}
            </header>
            <div className="brv-list">
              {round.matches.map((m, i) => {
                const isEven = i % 2 === 0
                const hasSibling = isEven ? i + 1 < round.matches.length : true
                return (
                  <div className={`brv-slot ${isEven ? 'brv-slot--even' : 'brv-slot--odd'}`} style={{ flexGrow: weights[i] }} key={m.key}>
                    {renderMatch(m, round)}
                    {ri > 0 && <i className="brv-c brv-c--in" aria-hidden="true" />}
                    {hasNext && <i className="brv-c brv-c--out" aria-hidden="true" />}
                    {hasNext && hasSibling && <i className="brv-c brv-c--join" aria-hidden="true" />}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
