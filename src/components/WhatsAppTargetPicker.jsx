import { useWhatsAppTarget } from '../lib/whatsappPreference'

export default function WhatsAppTargetPicker({ disabled = false, compact = false }) {
  const [target, choose] = useWhatsAppTarget()
  return <div className="whatsapp-target-picker">
    <span className="hint">{compact ? 'WhatsApp' : 'Abrir WhatsApp en:'}</span>
    <div className="seg" role="group" aria-label="Dónde abrir WhatsApp">
      {[['app', 'Aplicación instalada'], ['web', 'Navegador']].map(([value, label]) => <button key={value} type="button"
        className={`seg-btn ${target === value ? 'seg-btn--on' : ''}`} aria-pressed={target === value} disabled={disabled} onClick={() => choose(value)}>{label}</button>)}
    </div>
    {!compact && <small className="hint">Se aplica a todos los mensajes y chats del panel. Tú pulsas Enviar en WhatsApp.{target === 'app' && ' Si no abre la aplicación, elige Navegador.'}</small>}
  </div>
}
