import { useWhatsAppTarget } from '../lib/whatsappPreference'
import { whatsappLaunchUrl } from '../lib/whatsappLaunch'

export default function WhatsAppLink({ href, children, ...props }) {
  const [target] = useWhatsAppTarget()
  const launchHref = whatsappLaunchUrl(href, target, { allowEmptyText: true })
  if (!launchHref) return <button className={props.className} type="button" disabled title="Revisa el número de WhatsApp.">{children}</button>
  return <a {...props} href={launchHref} target={target === 'app' ? '_self' : '_blank'} rel="noopener noreferrer">{children}</a>
}
