import { useState } from 'react'
import { lightLogoUrl } from '../lib/lightLogo'

// Logo de un equipo en pantalla: primero la copia liviana y, si falla, el original.
// Para descargar se sigue usando el original (publicUrl).
export default function TeamLogo({ logo, alt = '', ...props }) {
  const [failedLogo, setFailedLogo] = useState(null)
  const light = failedLogo !== logo
  return <img {...props} src={light ? lightLogoUrl(logo) : logo} alt={alt} onError={light ? () => setFailedLogo(logo) : undefined} />
}
