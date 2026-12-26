// Cruce de la primera ronda en modo edición: cada lugar es un botón. Se toca un lugar y luego otro
// para intercambiarlos (un lugar "Vacío" también se puede mover), sacar un equipo a la banca o quitar el cruce.
export default function SlotCard({ label, a, b, selected, canRemove = false, onTouch, onClear, onRemove }) {
  const slot = (side, name) => (
    <div className={`bm-slot-row ${selected === side ? 'bm-team--sel' : ''}`}>
      <button type="button" aria-pressed={selected === side}
        className={`bm-team bm-team--slot ${name ? '' : 'bm-team--vacant'}`} onClick={() => onTouch(side)}>
        <span className="bm-name">{name || 'Vacío (Bye)'}</span>
      </button>
      {name && onClear && (
        <button type="button" className="bm-slot-clear" onClick={() => onClear(side)} title={`Quitar a ${name} de este cruce`} aria-label={`Quitar a ${name} de este cruce`}>×</button>
      )}
    </div>
  )
  return (
    <div className="bm bm--edit">
      <div className="bm-head">
        <span className="bm-num">{label}</span>
        {canRemove && onRemove && (
          <button type="button" className="bm-del" onClick={onRemove} title="Eliminar este cruce">Quitar</button>
        )}
      </div>
      {slot('a', a)}
      {slot('b', b)}
    </div>
  )
}
