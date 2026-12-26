import { useRef, useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'
import { useToast } from '../../../app/context/ToastContext'
import { prepareWhatsAppLaunch } from '../../../shared/lib/whatsappLaunch'
import { useWhatsAppTarget } from '../../../shared/lib/whatsappPreference'
import { teamAssignmentLink } from '../lib/teamAssignmentWhatsApp'
import { dateTime } from '../../../shared/lib/format'

export default function TeamAssignmentButton({ registration, assignments, whatsappTarget, busy }) {
  const [preferredTarget] = useWhatsAppTarget()
  const toast = useToast()
  const [selected, setSelected] = useState(''), [sending, setSending] = useState(false)
  const lock = useRef(false)
  if (registration.status !== 'approved') return null
  const options = assignments.items.filter((a) => a.registration_id === registration.id)
  // Si hay más de una asignación, exige elegirla en lugar de adivinar la fase.
  const context = options.length === 1 ? options[0] : options.find((a) => a.link_id === selected)
  const reason = assignments.error || (assignments.loading ? 'Cargando asignación…' : !options.length
    ? 'Falta una asignación pendiente, rival válido (MLBB) o vínculo con el cronograma y contacto válido.' : 'Elige la asignación que quieres informar.')
  const send = async () => {
    if (!context || busy || lock.current) return
    let launch
    try {
      launch = prepareWhatsAppLaunch(whatsappTarget ?? preferredTarget)
      lock.current = true; setSending(true)
      const { data, error } = await supabase.rpc('count_team_assignment_click', {
        p_edition_id: registration.edition_id, p_link_id: context.link_id,
        p_registration_id: registration.id, p_expected_hash: context.context_hash,
      })
      if (error) throw new Error(error.message)
      if (data?.registration_id !== registration.id || data.link_id !== context.link_id || data.context_hash !== context.context_hash) throw new Error('No se pudo validar el aviso. Actualiza la lista.')
      const href = teamAssignmentLink(data)
      if (!href) throw new Error('Revisa el contacto y los datos de la asignación.')
      launch.open(href)
    } catch (problem) { launch?.close(); toast.error(problem.message || 'No se pudo preparar el aviso.') }
    finally { lock.current = false; setSending(false); void assignments.refresh() }
  }
  return <span className="row-actions">
    {options.length > 1 && <select style={{ maxWidth: 200 }} aria-label={`Asignación de ${registration.team_name}`} value={selected} disabled={sending || busy} onChange={(e) => setSelected(e.target.value)}>
      <option value="">Elegir asignación</option>{options.map((a) => <option key={a.link_id} value={a.link_id}>{a.stage_name} · {a.event_title} · {dateTime(a.starts_at)}</option>)}
    </select>}
    <button className="btn btn--sm" type="button" disabled={sending || busy || !context || !teamAssignmentLink(context)} title={context ? teamAssignmentLink(context) ? `${context.event_title} · ${dateTime(context.starts_at)}` : 'Revisa el slot y el contacto. Para incluir slots FF aplica la migración 042.' : reason} onClick={send}>{sending ? 'Preparando…' : registration.game_key === 'ff' ? 'Informar grupo' : 'Informar bloque'}</button>
    <span className="hint" title="Clics para esta asignación y horario">{context?.click_count ?? 0}</span>
  </span>
}
