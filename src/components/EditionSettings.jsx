import { useEffect, useState } from 'react'
import '../tournament-modules.css'
import { supabase } from '../supabaseClient'
import { useToast } from '../context/ToastContext'
import { ErrorBox, Modal } from './ui'
import { rpc, MIGRATION_MESSAGE } from '../lib/tournamentModules'

export default function EditionSettings() {
  const toast = useToast()
  const [edition, setEdition] = useState(null), [preview, setPreview] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [action, setAction] = useState(null)
  useEffect(() => {
    supabase.from('tournament_editions').select('*').eq('status', 'active').single().then(({ data, error: err }) => { if (err) setError(MIGRATION_MESSAGE); else setEdition(data) })
  }, [])
  const review = async (mode) => {
    setBusy(true); setError('')
    try { const result = await rpc(mode === 'finish' ? 'edition_finish_preview' : 'edition_close_preview'); setAction(mode); setPreview(result) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const close = async (e) => {
    e.preventDefault(); const f = new FormData(e.currentTarget)
    setBusy(true); setError('')
    try {
      if (action === 'finish') {
        await rpc('finish_tournament_edition', { p_edition_id: preview.edition_id, p_confirmation: f.get('confirmation') })
        toast.success('Torneo finalizado. Resultados y pagos conservados para consulta.')
      } else {
        await rpc('close_tournament_edition', { p_edition_id: preview.edition_id, p_confirmation: f.get('confirmation'), p_next_name: f.get('next_name'), p_next_deadline: new Date(f.get('deadline')).toISOString() })
        toast.success('Edición archivada. La siguiente edición tiene las inscripciones cerradas.')
      }
      window.location.reload()
    } catch (err) { setError(err.message); try { setPreview(await rpc(action === 'finish' ? 'edition_finish_preview' : 'edition_close_preview')) } catch { /* conservar el diagnóstico anterior */ } } finally { setBusy(false) }
  }
  const blocked = preview && Object.values(preview.blockers).some((n) => n > 0)
  return <section className="card tm-room-overview"><span className="eyebrow">CICLO DEL TORNEO</span><h2>Edición y cierre del torneo</h2><ErrorBox error={error} /><p>Edición actual: <strong>{edition?.name || 'No disponible'}</strong></p>
    {edition?.finished_at ? <p className="hint">Torneo finalizado. Equipos, resultados y pagos se conservan para consulta. La web continúa mostrando esta edición.</p> : <p>Finaliza el torneo para cerrar sus inscripciones y conservar sus resultados y pagos, sin crear otra edición.</p>}
    {edition && !Object.hasOwn(edition, 'finished_at') && <p className="hint">Aplica la migración 044 para habilitar «Finalizar edición».</p>}
    <div className="row-actions">{!edition?.finished_at && <button type="button" className="btn btn--primary" disabled={!edition || busy || !Object.hasOwn(edition, 'finished_at')} onClick={() => review('finish')}>Revisar y finalizar edición</button>}<button type="button" className="btn" disabled={!edition || busy} onClick={() => review('archive')}>Archivar y preparar siguiente edición</button></div>
    <p className="hint">Archivar guarda FF y MLBB en Torneos anteriores y prepara otra edición con las listas de trabajo vacías e inscripciones cerradas.</p>
    {preview && <Modal title={`${action === 'finish' ? 'Finalizar' : 'Archivar'} ${edition.name}`} onClose={() => !busy && setPreview(null)}><ErrorBox error={error} /><h3>{action === 'finish' ? 'Datos que se conservarán' : 'Datos que se archivarán'}</h3><ul className="tm-archive-counts">{Object.entries(preview.counts).map(([key, n]) => <li key={key}>{key.replaceAll('_', ' ')}<strong>{n}</strong></li>)}</ul><h3>Pendientes</h3>{Object.entries(preview.blockers).map(([key, n]) => n > 0 && <p className="error-box" key={key}>{key}: {n}</p>)}{!blocked && <p>No hay pendientes que impidan continuar.</p>}
      <form onSubmit={close}>{action === 'archive' && <><label className="field">Nombre de la siguiente edición<input name="next_name" required minLength={3} maxLength={120} /></label><label className="field">Nuevo cierre de inscripciones<input name="deadline" type="datetime-local" required /></label></>}<label className="field">Escribe «{edition.name}» para confirmar<input name="confirmation" required autoComplete="off" /></label><p>{action === 'finish' ? 'Se cerrarán las inscripciones de toda la edición y se conservarán los datos para consulta. No se archiva ni se crea otra edición. Esta acción no tiene reapertura automática.' : 'El archivo quedará oculto hasta que lo publiques desde Torneos anteriores. Las inscripciones y transmisiones quedarán apagadas.'}</p><button className="btn btn--primary" disabled={busy || blocked}>{action === 'finish' ? 'Finalizar edición' : 'Archivar y preparar siguiente edición'}</button></form>
    </Modal>}
  </section>
}
