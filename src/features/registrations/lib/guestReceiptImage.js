// Imagen que reemplaza al comprobante de un equipo invitado (la base exige un comprobante).
export async function guestReceiptImage({ teamName, gameName }) {
  const canvas = document.createElement('canvas')
  canvas.width = 900; canvas.height = 520
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, 900, 520)
  ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 6; ctx.strokeRect(24, 24, 852, 472)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('RAGNAROK U-SERIES', 450, 100)
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 44px sans-serif'; ctx.fillText('INSCRITO POR LA ORGANIZACIÓN', 450, 180)
  ctx.fillStyle = '#86efac'; ctx.font = 'bold 32px sans-serif'; ctx.fillText('Equipo invitado · sin pago', 450, 235)
  ctx.textAlign = 'left'; ctx.fillStyle = '#e2e8f0'; ctx.font = '28px sans-serif'
  const fit = (text) => { let value = text; while (ctx.measureText(value).width > 720 && value.length > 4) value = value.slice(0, -2); return value === text ? text : value + '…' }
  ctx.fillText(fit(`Equipo: ${teamName}`), 90, 320)
  ctx.fillText(fit(`Juego: ${gameName}`), 90, 370)
  ctx.fillText(`Fecha: ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })}`, 90, 420)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('No se pudo crear la imagen del equipo invitado.')
  return new File([blob], 'invitado.png', { type: 'image/png' })
}
