// Mantiene el foco en el menú mientras está abierto y restaura el scroll al cerrar.
export function activateMobileMenu({ panel, closeButton, trigger, onClose, doc = document }) {
  const previousOverflow = doc.body.style.overflow
  doc.body.style.overflow = 'hidden'
  closeButton?.focus()
  const onKey = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
    if (event.key !== 'Tab') return
    const items = [...panel.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((node) => node.getClientRects().length > 0)
    const first = items[0], last = items.at(-1)
    if (!first) { event.preventDefault(); return }
    if (!panel.contains(doc.activeElement)) { event.preventDefault(); first.focus(); return }
    if (event.shiftKey && doc.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault(); first.focus() }
  }
  doc.addEventListener('keydown', onKey)
  doc.defaultView?.addEventListener('popstate', onClose)
  return () => {
    doc.body.style.overflow = previousOverflow
    doc.removeEventListener('keydown', onKey)
    doc.defaultView?.removeEventListener('popstate', onClose)
    if (trigger?.isConnected) trigger.focus({ preventScroll: true })
  }
}
