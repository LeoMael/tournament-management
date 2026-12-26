import { useEffect, useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'
import { useToast } from '../../../app/context/ToastContext'
import { teamConfirmationLink } from '../lib/teamWhatsApp'
import { whatsappLaunchUrl } from '../../../shared/lib/whatsappLaunch'
import { useWhatsAppTarget } from '../../../shared/lib/whatsappPreference'

function ConfirmationButton({ reg, busy = false, whatsappTarget, label = 'Confirmar inscripción', refreshCounter = true }) {
  const [preferredTarget] = useWhatsAppTarget()
  const target = whatsappTarget ?? preferredTarget
  const toast = useToast()
  const [count, setCount] = useState(reg.ff_confirmation_click_count ?? 0)
  const tracked = ['ff', 'mlbb'].includes(reg.game_key) && reg.status === 'approved'
  useEffect(() => {
    if (!tracked || !refreshCounter) return undefined
    let active = true
    const refresh = async () => {
      if (document.hidden) return
      const { data, error } = await supabase.from('registrations').select('ff_confirmation_click_count').eq('id', reg.id).maybeSingle()
      if (active && !error && data) setCount((old) => Math.max(old, data.ff_confirmation_click_count))
    }
    const run = () => { void refresh().catch(() => {}) }
    run(); const timer = window.setInterval(run, 15000); window.addEventListener('focus', run)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', run) }
  }, [tracked, reg.id, refreshCounter])
  const displayedCount = Math.max(count, reg.ff_confirmation_click_count ?? 0)
  if (reg.status !== 'approved' || !['mlbb', 'ff'].includes(reg.game_key)) return null
  const href = whatsappLaunchUrl(teamConfirmationLink(reg), target)
  const clicked = async () => {
    if (!tracked) return
    const { data, error } = await supabase.rpc('count_ff_squad_confirmation_click', { p_edition_id: reg.edition_id, p_registration_id: reg.id })
    if (error) toast.error('No se guardó el contador de confirmación. Comprueba la conexión y la migración 037.')
    else setCount((old) => Math.max(old, data.ff_confirmation_click_count))
  }
  return <>
    {href && !busy ? <a className="btn btn--sm btn--ok" href={href} target={target === 'app' ? '_self' : '_blank'} rel="noopener noreferrer" onClick={() => { void clicked().catch(() => toast.error('No se pudo guardar el contador.')) }} aria-label={`Confirmar inscripción de ${reg.team_name} por WhatsApp al capitán`}>{label}</a>
      : <button type="button" className="btn btn--sm btn--ok" disabled title={busy ? 'Hay una operación en curso.' : 'Comprueba el nombre y el WhatsApp del capitán.'}>{label}</button>}
    {tracked && <span className="hint" style={{ marginLeft: 6 }} title="Clics en Confirmar inscripción" aria-label={`${displayedCount} clics en Confirmar inscripción`}>{displayedCount}</span>}
  </>
}

export default function TeamConfirmationButton(props) {
  return <ConfirmationButton key={props.reg.id} {...props} />
}
