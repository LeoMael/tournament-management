import { compareScoring } from '../lib/scoringComparison'
import './ScoringComparison.css'

export default function ScoringComparison({ table, config, error = '', title }) {
  if (error || !Array.isArray(table)) return <p className="hint">{title ? `${title}: ` : ''}No se pudo comprobar la tabla de las bases. Las reglas de la fase se conservan.</p>
  const report = compareScoring(table, config)
  return <div className="scoring-comparison">
    <p className="hint" role="status"><strong>{title ? `${title} · ` : ''}{report.state === 'different' ? 'Hay diferencias con la tabla de las bases.' : report.state === 'match' ? 'Los puntos coinciden con la tabla de las bases.' : 'Tabla de las bases por verificar.'}</strong></p>
    {report.differences.length > 0 && <details><summary>Ver diferencias ({report.differences.length})</summary><ul>{report.differences.map((row) => <li key={row.label}>{row.label}: bases {row.bases} pts · fase {row.phase} pts</li>)}</ul></details>}
    {(report.missing.length > 0 || report.unreadable > 0) && <p className="hint">Comparación incompleta: faltan datos claros para {report.missing.length} criterios{report.unreadable > 0 ? ` y hay ${report.unreadable} filas que requieren revisión` : ''}. No se interpretan textos ambiguos.</p>}
    <p className="hint">Solo compara la tabla del sitio; no revisa el PDF ni cambia reglas o resultados.</p>
  </div>
}
