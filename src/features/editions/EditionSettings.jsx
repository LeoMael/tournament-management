import { useEffect, useState } from 'react'
import '../../styles/tournament-modules.css'
import { supabase } from '../../shared/lib/supabaseClient'
import { useToast } from '../../app/context/ToastContext'
import { ErrorBox, Modal } from '../../shared/components/ui'
import { rpc, MIGRATION_MESSAGE } from '../../shared/lib/tournamentModules'

export default function EditionSettings() {
  const toast = useToast()
  const [edition, setEdition] = useState(null), [preview, setPreview] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [action, setAction] = useState(null)
  const [teamsScope, setTeamsScope] = useState(false)
  const [archiveTeamsScope, setArchiveTeamsScope] = useState(false)
  useEffect(() => {
    supabase.from('tournament_editions').select('*').eq('status', 'active').single().then(({ data, error: err }) => { if (err) setError(MIGRATION_MESSAGE); else setEdition(data) })
    supabase.rpc('current_edition_lifecycle').then(({ data }) => { setTeamsScope(data?.finish_scope === 'teams'); setArchiveTeamsScope(data?.archive_scope === 'teams') })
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
        toast.success('Torneo por equipos finalizado. Las salas FF continúan por separado.')
      } else {
        await rpc('close_tournament_edition', { p_edition_id: preview.edition_id, p_confirmation: f.get('confirmation'), p_next_name: f.get('next_name'), p_next_deadline: new Date(f.get('deadline')).toISOString() })
        toast.success('Edición archivada. La siguiente edición tiene las inscripciones cerradas.')
      }
      window.location.reload()
    } catch (err) { setError(err.message); try { setPreview(await rpc(action === 'finish' ? 'edition_finish_preview' : 'edition_close_preview')) } catch { /* conservar el diagnóstico anterior */ } } finally { setBusy(false) }
  }
  const blocked = preview && Object.values(preview.blockers).some((n) => n > 0)
  return <section className="card tm-room-overview"><span className="eyebrow">CICLO DEL TORNEO</span><h2>Cierre y archivo del torneo por equipos</h2><ErrorBox error={error} /><p>Edición actual: <strong>{edition?.name || 'No disponible'}</strong></p>
    {edition?.finished_at ? <p className="hint">Torneo por equipos FF/MLBB finalizado. Sus resultados y pagos se conservan para consulta. Las salas Solo/Dúo se gestionan por separado.</p> : <p>Finaliza solo el torneo por equipos de Free Fire y MLBB. Las salas Solo/Dúo conservan su estado y no bloquean esta finalización.</p>}
    {edition && !teamsScope && <p className="hint">Aplica la migración 045, después de la 044, para finalizar el torneo sin afectar las salas FF.</p>}
    {edition && !archiveTeamsScope && <p className="hint">Aplica la migración 047 para archivar sin afectar las salas FF.</p>}
    <div className="row-actions">{!edition?.finished_at && <button type="button" className="btn btn--primary" disabled={!edition || busy || !teamsScope} onClick={() => review('finish')}>Revisar y finalizar torneo por equipos</button>}<button type="button" className="btn" disabled={!edition || busy || !archiveTeamsScope} onClick={() => review('archive')}>Archivar y preparar siguiente edición</button></div>
    <p className="hint">Archivar guarda solo el torneo por equipos FF/MLBB y prepara el siguiente con inscripciones de equipos cerradas. Las salas Solo/Dúo mantienen sus datos, accesos y estado.</p>
    {preview && <Modal title={`${action === 'finish' ? 'Finalizar torneo por equipos ·' : 'Archivar torneo por equipos ·'} ${edition.name}`} onClose={() => !busy && setPreview(null)}><ErrorBox error={error} /><h3>{action === 'finish' ? 'Datos que se conservarán' : 'Datos que se archivarán'}</h3><ul className="tm-archive-counts">{Object.entries(preview.counts).map(([key, n]) => <li key={key}>{key.replaceAll('_', ' ')}<strong>{n}</strong></li>)}</ul><h3>Pendientes</h3>{Object.entries(preview.blockers).map(([key, n]) => n > 0 && <p className="error-box" key={key}>{key}: {n}</p>)}{!blocked && <p>No hay pendientes que impidan continuar.</p>}
      <form onSubmit={close}>{action === 'archive' && <><label className="field">Nombre de la siguiente edición<input name="next_name" required minLength={3} maxLength={120} /></label><label className="field">Cierre de inscripciones del siguiente torneo por equipos<input name="deadline" type="datetime-local" required /></label></>}<label className="field">Escribe «{edition.name}» para confirmar<input name="confirmation" required autoComplete="off" /></label><p>{action === 'finish' ? 'Se cerrará el torneo por equipos FF/MLBB y sus datos quedarán para consulta. Las salas Solo/Dúo no se cancelan ni se cierran. No se archiva ni se crea otra edición.' : 'El archivo de FF/MLBB quedará oculto hasta que lo publiques desde Torneos anteriores. Las inscripciones de equipos y transmisiones quedarán apagadas; las salas Solo/Dúo continúan por separado.'}</p><button className="btn btn--primary" disabled={busy || blocked}>{action === 'finish' ? 'Finalizar torneo por equipos' : 'Archivar y preparar siguiente edición'}</button></form>
    </Modal>}
  </section>
}
