// Copia de u-series/src/lib/teamPhone.js (web pública): mismas reglas para el WhatsApp del
// capitán cuando el admin inscribe un equipo desde el panel.
function normalizeSoloPhone(value) {
  const phone = String(value ?? '').trim().replace(/^\+/, '').replace(/[\s()\u200b-\u200d-]/g, '')
  return /^51\d{9}$/.test(phone) ? phone.slice(2) : phone
}
const validSoloPhone = (value) => /^\d{9}$/.test(normalizeSoloPhone(value))
export { normalizeSoloPhone as normalizePeruPhone, validSoloPhone as validPeruPhone }

// Países para el WhatsApp del capitán en la inscripción de equipos. Perú sigue guardándose
// con 9 dígitos, como siempre; los demás se guardan con el código del país delante
// (ej.: 393331234567), formato que el panel ya usa para abrir WhatsApp.
// lengths: dígitos del número sin el código del país. trunkZero: el 0 inicial local se quita.
export const PHONE_COUNTRIES = [
  { code: 'PE', name: 'Perú', dial: '51', lengths: [9], example: '987654321' },
  { code: 'BO', name: 'Bolivia', dial: '591', lengths: [8], example: '71234567' },
  { code: 'CL', name: 'Chile', dial: '56', lengths: [9], example: '912345678' },
  { code: 'EC', name: 'Ecuador', dial: '593', lengths: [9], trunkZero: true, example: '991234567' },
  { code: 'CO', name: 'Colombia', dial: '57', lengths: [10], example: '3001234567' },
  { code: 'AR', name: 'Argentina', dial: '54', lengths: [10, 11], trunkZero: true, mobileNine: true, example: '91123456789' },
  { code: 'VE', name: 'Venezuela', dial: '58', lengths: [10], trunkZero: true, example: '4121234567' },
  { code: 'PY', name: 'Paraguay', dial: '595', lengths: [9], trunkZero: true, example: '981123456' },
  { code: 'UY', name: 'Uruguay', dial: '598', lengths: [8], trunkZero: true, example: '94123456' },
  { code: 'MX', name: 'México', dial: '52', lengths: [10], example: '5512345678' },
  { code: 'ES', name: 'España', dial: '34', lengths: [9], example: '612345678' },
  { code: 'IT', name: 'Italia', dial: '39', lengths: [9, 10], example: '3331234567' },
  { code: 'OTHER', name: 'Otro país', dial: '', lengths: [], example: '+81 9012345678' },
]

export const DEFAULT_PHONE_COUNTRY = 'PE'

export const phoneCountry = (code) => PHONE_COUNTRIES.find((country) => country.code === code) || PHONE_COUNTRIES[0]

// Solo se permiten dígitos, espacios, guiones, paréntesis y un + inicial; cualquier otra cosa
// (letras, puntos…) se conserva para que la validación la rechace.
const stripSeparators = (value) => String(value ?? '').trim().replace(/[\s()\u200b-\u200d-]/g, '')

// Devuelve el número tal como se guarda, o '' si no es válido para el país elegido.
export function teamWhatsappValue(countryCode, value) {
  const country = phoneCountry(countryCode)
  if (country.code === 'PE') {
    const phone = normalizeSoloPhone(value)
    return validSoloPhone(phone) ? phone : ''
  }
  const raw = stripSeparators(value)
  if (country.code === 'OTHER') {
    // Número internacional completo: +81 90…, 0081 90… o 8190…
    let digits = raw.startsWith('+') ? raw.slice(1) : raw.startsWith('00') ? raw.slice(2) : raw
    if (!/^[1-9]\d{9,14}$/.test(digits)) return ''
    if (digits.startsWith('51')) return '' // Perú se elige en la lista
    return digits
  }
  let digits = raw.startsWith('+') ? raw.slice(1) : raw.startsWith('00') ? raw.slice(2) : raw
  if (!/^\d+$/.test(digits)) return ''
  const international = raw.startsWith('+') || raw.startsWith('00')
  if (international) {
    if (!digits.startsWith(country.dial)) return ''
    digits = digits.slice(country.dial.length)
  } else if (digits.startsWith(country.dial) && country.lengths.includes(digits.length - country.dial.length)) {
    digits = digits.slice(country.dial.length)
  }
  if (country.trunkZero && digits.startsWith('0')) digits = digits.slice(1)
  // Argentina: WhatsApp necesita el 9 de celular delante del código de área.
  if (country.mobileNine && digits.length === 10) digits = '9' + digits
  if (country.mobileNine && !digits.startsWith('9')) return ''
  if (!country.lengths.includes(digits.length) || digits.startsWith('0')) return ''
  const full = country.dial + digits
  return /^[1-9]\d{7,14}$/.test(full) ? full : ''
}

export const validTeamWhatsapp = (countryCode, value) => Boolean(teamWhatsappValue(countryCode, value))

// Texto para mostrar el número guardado en el resumen (+39 3331234567).
export function teamWhatsappLabel(countryCode, value) {
  const phone = teamWhatsappValue(countryCode, value)
  if (!phone) return ''
  const country = phoneCountry(countryCode)
  if (country.code === 'PE') return phone
  if (country.code === 'OTHER') return `+${phone}`
  return `+${country.dial} ${phone.slice(country.dial.length)}`
}

export function teamWhatsappError(countryCode, value) {
  const country = phoneCountry(countryCode)
  if (!String(value ?? '').trim()) return 'Escribe tu WhatsApp de contacto.'
  if (country.code === 'PE') return 'Tu WhatsApp debe tener exactamente 9 dígitos. Si tu número no es de Perú, elige tu país en la lista.'
  if (country.code === 'OTHER') return 'Escribe tu número completo con el código de tu país, por ejemplo +81 9012345678. Si eres de Perú, elige Perú en la lista.'
  return `Revisa tu WhatsApp de ${country.name}: escribe tu número sin el código +${country.dial}, por ejemplo ${country.example}.`
}
