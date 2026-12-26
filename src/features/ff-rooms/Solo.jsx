import { useCallback, useEffect, useState } from 'react'
import { ffRoomSettings } from './lib/ffRoomSettings'
import { supabase } from '../../shared/lib/supabaseClient'
import { useAuth } from '../../app/context/AuthContext'
import { useToast } from '../../app/context/ToastContext'
import { ErrorBox, Modal, PageHeader, Spinner } from '../../shared/components/ui'
import { money, dateTime, toLocalInput } from '../../shared/lib/format'
import { allRows, rpc, SOLO_STATUS, MIGRATION_MESSAGE } from '../../shared/lib/tournamentModules'
import { soloPhones, soloAiPrompt, downloadSoloPhones } from './lib/soloExports'
import { soloPaymentRows, soloPaymentTotals } from './lib/soloPayments'
import { soloResultPeople } from './lib/soloResultImport'
import SoloResults from './components/SoloResults'
import SoloResultImport from './components/SoloResultImport'
import SoloParticipantDetail from './components/SoloParticipantDetail'
import SoloScheduleForm from './components/SoloScheduleForm'
import SoloRoomAccess, { SoloWhatsAppButton } from './components/SoloRoomAccess'
import SoloPayments from './components/SoloPayments'
import SoloPaymentRecipient from './components/SoloPaymentRecipient'
import RoomCapacityVisibility from './components/RoomCapacityVisibility'
import '../../styles/tournament-modules.css'
import './solo-layout.css'

export function RoomForm({ room, onSave, onClose, busy }) {
  return <Modal title={room ? (room.status === 'draft' ? 'Editar borrador' : 'Editar sala') : 'Nueva sala Solo'} onClose={onClose}>
    <form onSubmit={(e) => { e.preventDefault(); const data = Object.fromEntries(new FormData(e.currentTarget)); onSave({ ...data, scheduled_at: new Date(data.scheduled_at).toISOString(), closes_at: new Date(data.closes_at).toISOString() }) }}>
      <label className="field">Nombre<input name="name" minLength={3} maxLength={100} required defaultValue={room?.name} /></label>
      <div className="form-row">{[['closes_at', 'Cierre de inscripción'], ['scheduled_at', 'Fecha de partida']].map(([key, label]) => <label className="field" key={key}>{label}<input name={key} type="datetime-local" required defaultValue={toLocalInput(room?.[key])} /></label>)}</div>
      <div className="form-row">{[['capacity', 'Cupo de jugadores', 50, 2, 100, 1], ['entry_price', 'Entrada S/', 0, 0, 10000, .01], ['kill_reward', 'Por kill S/', 0, 0, 10000, .01], ['booyah_reward', 'Bono Booyah S/', 0, 0, 1000000, .01]].map(([key, label, fallback, min, max, step]) => <label className="field" key={key}>{label}<input name={key} type="number" min={min} max={max} step={step} required defaultValue={room?.[key] ?? fallback} /></label>)}</div>
      <p className="hint">Una inscripción cubre una partida. El ganador recibe sus kills más Booyah. Las condiciones quedan fijas cuando se inscribe el primer jugador.</p>
      <button className="btn btn--primary" disabled={busy}>{room && room.status !== 'draft' ? 'Guardar cambios' : 'Guardar borrador'}</button>
    </form>
  </Modal>
}

export default function Solo({ embedded = false, refreshKey = 0, focusRoomId = '', whatsappTarget, directStart = false }) {
  const { role } = useAuth(), admin = role === 'admin'
  const toast = useToast()
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState(''), [editing, setEditing] = useState(null), [dialog, setDialog] = useState(null)
  const [view, setView] = useState('registrations'), [query, setQuery] = useState(''), [roomFilter, setRoomFilter] = useState('all')
  const [paymentFilter, setPaymentFilter] = useState('positive')
  const [resultDrafts, setResultDrafts] = useState({})
  const [resultOrder, setResultOrder] = useState('slot')
  const [roomAccess, setRoomAccess] = useState(null)
  const [detailId, setDetailId] = useState('')
  const [scheduleRoomId, setScheduleRoomId] = useState('')
  const [importRoomId, setImportRoomId] = useState('')
  useEffect(() => {
    if (!Object.keys(resultDrafts).length) return undefined
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [resultDrafts])
  const load = useCallback(async (focusId) => {
    try {
      const [rooms, registrations, results, payments, settings] = await Promise.all([allRows('solo_rooms'), allRows('solo_registrations'), allRows('solo_results', 'registration_id'), allRows('solo_payments'), supabase.from('tournament_settings').select('*').eq('id', 1).single()])
      if (settings.error) throw settings.error
      setData({ rooms: rooms.sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at)), registrations, results, payments, settings: ffRoomSettings(settings.data) }); setError('')
      if (typeof focusId === 'string' && focusId) { setSelected(focusId); setRoomFilter('all'); setView('registrations') }
    } catch (err) { setError(`${err.message}. ${MIGRATION_MESSAGE}`) }
  }, [])
  useEffect(() => { void load() }, [load, refreshKey])
  useEffect(() => { if (focusRoomId) void load(focusRoomId) }, [load, focusRoomId])
  const roomOptions = data?.rooms.filter((r) => roomFilter === 'all'
    || (roomFilter === 'paused' ? r.status === 'open' && r.is_paused
      : r.status === roomFilter && !(roomFilter === 'open' && r.is_paused))) ?? []
  const room = roomOptions.find((r) => r.id === selected) || roomOptions[0]
  const counterRoomId = room?.id
  const counterEditionId = data?.settings.edition_id
  useEffect(() => {
    if (!counterRoomId || !counterEditionId) return undefined
    let active = true, refreshing = false
    const refresh = async () => {
      if (refreshing || document.hidden) return
      refreshing = true
      try {
        const rows = []
        for (let start = 0; ; start += 500) {
          const { data: counts, error: problem } = await supabase.from('solo_registrations')
            .select('id,confirmation_click_count,access_click_count').eq('edition_id', counterEditionId).eq('room_id', counterRoomId).order('id').range(start, start + 499)
          if (problem || !active) return
          rows.push(...counts)
          if (counts.length < 500) break
        }
        const countsById = new Map(rows.map((p) => [p.id, p]))
        if (active) setData((current) => current ? { ...current, registrations: current.registrations.map((p) => countsById.has(p.id) ? { ...p, confirmation_click_count: Math.max(p.confirmation_click_count ?? 0, countsById.get(p.id).confirmation_click_count), access_click_count: Math.max(p.access_click_count ?? 0, countsById.get(p.id).access_click_count) } : p) } : current)
      } finally { refreshing = false }
    }
    const safelyRefresh = () => { void refresh().catch(() => {}) }
    safelyRefresh()
    const interval = window.setInterval(safelyRefresh, 15000)
    window.addEventListener('focus', safelyRefresh)
    return () => { active = false; window.clearInterval(interval); window.removeEventListener('focus', safelyRefresh) }
  }, [counterRoomId, counterEditionId])
  const countConfirmation = async (person, targetRoom) => {
    try {
      const saved = await rpc('count_solo_confirmation_click', { p_edition_id: data.settings.edition_id, p_room_id: targetRoom.id, p_registration_id: person.id })
      setData((current) => ({ ...current, registrations: current.registrations.map((p) => p.id === saved.id ? { ...p, confirmation_click_count: Math.max(p.confirmation_click_count ?? 0, saved.confirmation_click_count) } : p) }))
    } catch (err) {
      toast.error(err.message.includes('count_solo_confirmation_click') ? 'Aplica la migración 022 para guardar el contador de confirmaciones.' : `No se guardó el contador: ${err.message}`)
    }
  }
  const countAccess = async (person, targetRoom) => {
    try {
      const saved = await rpc('count_solo_access_click', { p_edition_id: data.settings.edition_id, p_room_id: targetRoom.id, p_registration_id: person.id })
      setData((current) => ({ ...current, registrations: current.registrations.map((p) => p.id === saved.id ? { ...p, access_click_count: Math.max(p.access_click_count ?? 0, saved.access_click_count) } : p) }))
    } catch (err) {
      toast.error(err.message.includes('count_solo_access_click') ? 'Aplica la migración 023 para guardar el contador de acceso.' : `No se guardó el contador de acceso: ${err.message}`)
    }
  }
  const saveSchedule = async (values) => {
    if (busy) return 'Hay otra operación en curso. Intenta de nuevo.'
    setBusy(true)
    try {
      const saved = await rpc('update_solo_room_details', { p_edition_id: data.settings.edition_id, p_room_id: values.room_id, p_name: values.name, p_scheduled_at: values.scheduled_at, p_closes_at: values.closes_at })
      setSelected(saved.id)
      setData((current) => ({ ...current, rooms: current.rooms.map((r) => r.id === saved.id ? { ...r, name: saved.name, scheduled_at: saved.scheduled_at, closes_at: saved.closes_at } : r).sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at)) }))
      setScheduleRoomId('')
      toast.success('Sala actualizada. El precio, los premios y los participantes se conservan.')
      await load()
      return null
    } catch (err) {
      return err.message.includes('update_solo_room_details')
        ? 'Para editar el nombre y el horario, aplica la migración 027 en Supabase y actualiza el panel.'
        : err.message
    } finally { setBusy(false) }
  }
  const act = async (action, extra = {}) => {
    if (busy) return
    setBusy(true)
    try {
      let saved
      if (action === 'start_direct') {
        saved = await rpc('start_ff_room_directly', { p_edition_id: data.settings.edition_id, p_kind: 'solo_kills', p_room_id: extra.room_id })
      } else if (action === 'delete') {
        saved = await rpc('delete_solo_room', { p_edition_id: data.settings.edition_id, p_room_id: extra.room_id, p_confirmation: extra.confirmation })
      } else if (action === 'announce') {
        saved = await rpc('set_solo_room_announcement', { p_edition_id: data.settings.edition_id, p_room_id: extra.room_id, p_is_announced: extra.is_announced })
      } else if (action === 'pause') {
        saved = await rpc('set_solo_room_paused', { p_edition_id: data.settings.edition_id, p_room_id: extra.room_id, p_is_paused: extra.is_paused })
      } else {
        saved = await rpc('manage_solo', { p_action: action, p_data: { edition_id: data.settings.edition_id, room_id: room?.id, ...extra } })
      }
      if (action === 'create') { setSelected(saved.id); setView('registrations'); setRoomFilter('all') }
      if (action === 'start_direct') { setSelected(saved.id); setView('results'); setRoomFilter('all') }
      if (action === 'delete' && room?.id === extra.room_id) { setSelected(''); setQuery(''); setView('registrations') }
      if (action === 'delete') setResultDrafts((drafts) => { const next = { ...drafts }; delete next[extra.room_id]; return next })
      const message = action === 'pause'
        ? (extra.is_paused ? 'Inscripciones pausadas. La sala y sus inscritos se conservan.' : 'Inscripciones reanudadas.')
        : action === 'announce'
        ? (extra.is_announced ? 'Sala anunciada. Las inscripciones siguen cerradas.' : 'Anuncio oculto.')
        : action === 'delete' ? 'Sala eliminada.' : 'Cambios guardados.'
      toast.success(message); setEditing(null); setDialog(null); await load()
    } catch (err) {
      toast.error(action === 'pause' && err.message.includes('set_solo_room_paused')
        ? 'Para pausar inscripciones, aplica la migración 020 en Supabase y actualiza el panel.'
        : action === 'announce' && err.message.includes('set_solo_room_announcement')
        ? 'Para anunciar salas, aplica la migración 017 en Supabase y actualiza la página.'
        : action === 'delete' && err.message === 'Primero finaliza o cancela la sala antes de eliminarla' && data.rooms.some((r) => r.id === extra.room_id && r.status === 'open' && r.is_paused)
        ? 'Para eliminar una sala pausada vacía, aplica la migración 028 en Supabase.'
        : action === 'delete' && err.message.includes('delete_solo_room')
        ? 'Para eliminar estas salas, aplica la migración 015 en Supabase y actualiza la página.'
        : err.message)
    } finally { setBusy(false) }
  }
  const saveParticipantPhones = async (target, targetRoom, values) => {
    if (busy) return 'Hay otra operación en curso. Intenta de nuevo.'
    setBusy(true)
    try {
      const saved = await rpc('update_solo_registration_phones', { p_edition_id: data.settings.edition_id, p_room_id: targetRoom.id, p_registration_id: target.id, p_whatsapp: values.whatsapp, p_prize_yape_phone: values.prize_yape_phone })
      setData((current) => ({ ...current, registrations: current.registrations.map((p) => p.id === saved.id ? { ...p, whatsapp: saved.whatsapp, prize_yape_phone: saved.prize_yape_phone } : p) }))
      toast.success('WhatsApp de contacto y Yape para premios actualizados.')
      return null
    } catch (err) {
      return err.message.includes('update_solo_registration_phones')
        ? 'Aplica la migración 021 en Supabase para editar estos números.' : err.message
    } finally { setBusy(false) }
  }
  const deleteParticipant = async (target, targetRoom, confirmation) => {
    if (busy) return 'Hay otra operación en curso. Intenta de nuevo.'
    setBusy(true)
    try {
      await rpc('delete_solo_registration', { p_edition_id: data.settings.edition_id, p_room_id: targetRoom.id, p_registration_id: target.id, p_confirmation: confirmation })
      setData((current) => ({ ...current, registrations: current.registrations.filter((p) => p.id !== target.id) }))
      setResultDrafts((drafts) => {
        if (!drafts[targetRoom.id]) return drafts
        const nextRoom = { ...drafts[targetRoom.id] }; delete nextRoom[target.id]
        return { ...drafts, [targetRoom.id]: nextRoom }
      })
      setDetailId('')
      toast.success('Participante eliminado. Los slots de los demás se conservan.')
      await load()
      return null
    } catch (err) {
      return err.message.includes('delete_solo_registration')
        ? 'Para eliminar participantes, aplica la migración 018 en Supabase y actualiza el panel.'
        : err.message
    } finally { setBusy(false) }
  }
  if (!data) return error ? <ErrorBox error={error} /> : <Spinner />
  const people = data.registrations.filter((p) => p.room_id === room?.id)
    .sort((a, b) => (a.slot ?? Infinity) - (b.slot ?? Infinity)
      || String(a.created_at).localeCompare(String(b.created_at)) || a.id.localeCompare(b.id))
  // Sala abierta sin inscritos activos: aún se pueden corregir todas las condiciones.
  const fullEdit = room?.status === 'open' && !people.some((p) => ['pending', 'approved'].includes(p.status))
  const resultById = Object.fromEntries(data.results.map((r) => [r.registration_id, r]))
  const approved = people.filter((p) => p.status === 'approved')
  const exportPhones = () => {
    try {
      const phones = soloPhones(approved)
      if (!phones.length) { toast.error('No hay números registrados para exportar.'); return }
      downloadSoloPhones(room, phones)
      toast.success(`Excel exportado: ${phones.length} números únicos de aprobados de esta sala.`)
    } catch { toast.error('No se pudo generar el Excel. Intenta de nuevo.') }
  }
  const copyForAi = async () => {
    try {
      await navigator.clipboard.writeText(soloAiPrompt(room, approved))
      toast.success('Prompt y nómina completa copiados. Pégalos en la IA junto con la captura final.')
    } catch { toast.error('No se pudo copiar. Comprueba el permiso del portapapeles del navegador.') }
  }
  const initialResults = Object.fromEntries(approved.map((p) => [p.id, { kills: resultById[p.id]?.kills ?? 0, booyah: resultById[p.id]?.booyah ?? false }]))
  const roomResults = { ...initialResults, ...resultDrafts[room?.id] }
  const resultsDirty = approved.some((p) => !resultById[p.id]
    || roomResults[p.id].reviewRequired
    || String(roomResults[p.id].kills) !== String(resultById[p.id].kills)
    || roomResults[p.id].booyah !== resultById[p.id].booyah)
  const changeResult = (id, patch) => {
    const next = { ...roomResults, [id]: { ...roomResults[id], ...patch } }
    if (patch.booyah) Object.keys(next).forEach((key) => { next[key] = { ...next[key], booyah: key === id } })
    setResultDrafts((drafts) => ({ ...drafts, [room.id]: next }))
  }
  const saveResults = async () => {
    if (busy || !resultsDirty) return
    if (approved.some((p) => roomResults[p.id].reviewRequired)) {
      toast.error('Resuelve y confirma todos los jugadores pendientes de revisión, incluidos los ocultos por el buscador.'); return
    }
    const rows = approved.map((p) => ({ registration_id: p.id, kills: roomResults[p.id].kills, booyah: roomResults[p.id].booyah }))
    if (!rows.length) return
    if (rows.some((r) => String(r.kills).trim() === '' || !Number.isInteger(Number(r.kills)) || Number(r.kills) < 0 || Number(r.kills) > 1000)) {
      toast.error('Revisa las kills de todos los jugadores: deben ser enteros entre 0 y 1000.'); return
    }
    setBusy(true)
    try {
      const saved = await rpc('save_solo_results', { p_edition_id: data.settings.edition_id, p_room_id: room.id, p_results: rows.map((r) => ({ ...r, kills: Number(r.kills) })) })
      setData((current) => ({ ...current, results: [...current.results.filter((r) => r.room_id !== room.id), ...saved] }))
      setResultDrafts((drafts) => { const next = { ...drafts }; delete next[room.id]; return next })
      toast.success('Todos los resultados de la sala guardados.')
    } catch (err) {
      toast.error(err.message.includes('save_solo_results') ? 'Para guardar toda la sala, aplica la migración 012 en Supabase.' : err.message)
    } finally { setBusy(false) }
  }
  const importResults = (draft) => {
    if (busy || !room || room.status !== 'playing' || importRoomId !== room.id) return 'La sala cambió o ya no está en juego. Vuelve a abrir la importación.'
    setResultDrafts((current) => ({ ...current, [room.id]: draft }))
    setResultOrder('position')
    setView('results'); setQuery(''); setImportRoomId('')
    toast.success('Borrador cargado. Revisa los pendientes antes de guardar todos los resultados.')
    return null
  }
  const payments = data.payments.filter((p) => people.some((a) => a.id === p.registration_id))
  const dialogPayment = dialog?.action === 'pay' ? data.payments.find((p) => p.id === dialog.extra.payment_id) : null
  const dialogRecipient = dialogPayment ? data.registrations.find((p) => p.id === dialogPayment.registration_id) : null
  const detailPerson = data.registrations.find((p) => p.id === detailId)
  const detailRoom = detailPerson ? data.rooms.find((r) => r.id === detailPerson.room_id) : null
  const scheduleRoom = data.rooms.find((r) => r.id === scheduleRoomId)
  const filteredPeople = people.filter((p) => `${p.slot != null ? `slot ${p.slot} #${p.slot}` : ''} ${p.nickname} ${p.full_name} ${p.whatsapp} ${p.prize_yape_phone || ''} ${p.institution}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const due = data.payments.filter((p) => !p.paid_at).reduce((sum, p) => sum + Number(p.amount), 0)
  const filteredPayments = soloPaymentRows(payments.filter((payment) => filteredPeople.some((person) => person.id === payment.registration_id)), paymentFilter, resultById)
  const visiblePeople = view === 'results' ? soloResultPeople(filteredPeople.filter((p) => p.status === 'approved'), roomResults, resultOrder) : filteredPeople
  const tableKey = `${room?.id}-${view}-${query}-${view === 'payments' ? paymentFilter : view === 'results' ? resultOrder : ''}`
  const rowCount = view === 'payments' ? filteredPayments.length : visiblePeople.length
  const badge = (status, paused = false) => {
    const shownStatus = status === 'open' && paused ? 'paused' : status
    return <span className={`tm-status tm-status--${shownStatus}`}>{SOLO_STATUS[shownStatus]}</span>
  }
  const confirmRoomDeletion = (targetRoom) => {
    const registrations = data.registrations.filter((p) => p.room_id === targetRoom.id)
    const ids = new Set(registrations.map((p) => p.id))
    const roomPayments = data.payments.filter((p) => ids.has(p.registration_id))
    const unpaid = roomPayments.filter((p) => !p.paid_at).reduce((sum, p) => sum + Number(p.amount), 0)
    setDialog({ action: 'delete', title: 'Eliminar sala permanentemente', confirmName: targetRoom.name,
      text: `Se eliminará «${targetRoom.name}» con ${registrations.length} inscripciones, ${data.results.filter((r) => r.room_id === targetRoom.id).length} resultados y ${roomPayments.length} registros de pago. Esta acción es permanente.`,
      warning: unpaid > 0 ? `Incluye ${money(unpaid)} pendientes de pago o devolución. Eliminarlos no realiza ningún pago ni devolución.` : null,
      extra: { room_id: targetRoom.id } })
  }
  return <div className="tournament-admin solo-admin">
    {!embedded && <PageHeader eyebrow="Competición / Free Fire" title="Solo por kills y Booyah" actions={<><button className="btn" disabled={busy} onClick={load}>Actualizar</button>{admin && <button className="btn btn--primary" disabled={busy} onClick={() => setEditing({})}>+ Nueva sala</button>}</>} />}
    <ErrorBox error={error} />
    {data.registrations.some((p) => !Object.hasOwn(p, 'slot')) && <p className="tm-notice">Para asignar slots al aprobar jugadores, aplica la migración 013 en Supabase.</p>}
    <div className="solo-summary" aria-label="Resumen de Free Fire Solo">
      <span><strong>{data.rooms.length}</strong> salas</span>
      <span><strong>{data.registrations.filter((r) => r.status === 'pending').length}</strong> por revisar</span>
      <span><strong>{data.registrations.filter((r) => r.status === 'approved').length}</strong> aprobados</span>
      <span><strong>{money(due)}</strong> por pagar</span>
    </div>
    <div className="solo-workspace">
      <aside className="solo-room-list" aria-label="Tus salas">
        <div className="tm-section-head"><h2>Tus salas</h2><span className="tm-count">{data.rooms.length}</span></div>
        <label className="field"><span>Estado</span><select disabled={busy} value={roomFilter} onChange={(e) => { setRoomFilter(e.target.value); setQuery('') }}><option value="all">Todas las salas</option>{['draft', 'open', 'paused', 'closed', 'playing', 'finished', 'cancelled'].map((status) => <option key={status} value={status}>{SOLO_STATUS[status]}</option>)}</select></label>
        {roomOptions.map((r) => {
          const count = data.registrations.filter((p) => p.room_id === r.id && ['pending', 'approved'].includes(p.status)).length
          const canDelete = admin && (['open', 'closed', 'finished', 'cancelled'].includes(r.status)
            || ((r.status === 'draft' || (r.status === 'open' && r.is_paused)) && !data.registrations.some((p) => p.room_id === r.id)
              && !data.results.some((result) => result.room_id === r.id)))
          return <div className="tm-room-item" key={r.id}>
            <button type="button" disabled={busy} className={`tm-room-option ${canDelete ? 'tm-room-option--deletable' : ''} ${r.id === room?.id ? 'tm-room-option--active' : ''}`} aria-pressed={r.id === room?.id} onClick={() => { setSelected(r.id); setQuery('') }}><span className="tm-room-option__top"><strong>{r.name}</strong>{badge(r.status, r.is_paused)}{r.status === 'draft' && r.is_announced && <span className="tm-status tm-status--published">Anunciada</span>}</span><small>{count ? `${count} jugadores` : 'Sin jugadores'}</small></button>
            {canDelete && <button type="button" className="tm-room-delete" disabled={busy} aria-label={`Eliminar sala ${r.name}`} title="Eliminar sala" onClick={() => confirmRoomDeletion(r)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" /></svg></button>}
          </div>
        })}
        {!roomOptions.length && <p className="hint">{data.rooms.length ? 'Sin salas con este estado.' : 'Crea tu primera sala para empezar.'}</p>}
      </aside>
      <div className="tm-room-detail">
        {room ? <>
          <section className="card tm-room-overview solo-overview">
            {admin && <RoomCapacityVisibility key={`capacity-${room.id}`} room={room} kind="solo_kills" editionId={data.settings.edition_id} disabled={busy} onChanged={(show_capacity) => setData((current) => ({ ...current, rooms: current.rooms.map((row) => row.id === room.id ? { ...row, show_capacity } : row) }))} />}
            <div className="solo-room-heading"><h2>{room.name}</h2>{badge(room.status, room.is_paused)}{room.status === 'draft' && room.is_announced && <span className="tm-status tm-status--published">Anuncio visible</span>}<span className="solo-occupancy">{people.filter((p) => ['pending', 'approved'].includes(p.status)).length} / {room.capacity} participantes</span><span className="solo-rates">{money(room.kill_reward)} / kill · + {money(room.booyah_reward)} Booyah</span></div>
            <details className="solo-details" key={room.id}><summary>Detalles de la sala</summary><div className="solo-detail-values"><span>Partida <strong>{dateTime(room.scheduled_at)}</strong></span><span>Cierre <strong>{dateTime(room.closes_at)}</strong></span><span>Entrada <strong>{money(room.entry_price)}</strong></span><span>Por kill <strong>{money(room.kill_reward)}</strong></span><span>Bono Booyah <strong>{money(room.booyah_reward)}</strong></span></div>{<SoloRoomAccess key={room.id} room={room} editionId={data.settings.edition_id} onSaved={setRoomAccess} />}{room.cancellation_reason && <p className="hint">Motivo de cancelación: {room.cancellation_reason}</p>}</details>
            <div className="tm-actions">
              {admin && room.status === 'draft' && <><button className="btn" disabled={busy} onClick={() => setEditing(room)}>Editar sala</button><button type="button" className="btn" disabled={busy} onClick={() => act('announce', { room_id: room.id, is_announced: !room.is_announced })}>{room.is_announced ? 'Ocultar anuncio' : 'Anunciar sala'}</button><button className="btn btn--primary" disabled={busy} onClick={() => setDialog({ action: 'open', title: 'Abrir inscripciones', text: 'El precio, el cupo y los premios quedarán fijados cuando se inscriba el primer jugador. Mientras no haya inscritos, podrás corregirlos con «Editar sala».' })}>Abrir inscripciones</button></>}
              {admin && room.status === 'open' && <button type="button" className={`btn ${room.is_paused ? 'btn--primary' : ''}`} disabled={busy} onClick={() => setDialog({ action: 'pause', title: room.is_paused ? 'Reanudar inscripciones' : 'Pausar inscripciones', text: room.is_paused ? 'La sala volverá a aceptar jugadores si su fecha de cierre aún no ha pasado.' : 'La sala dejará de aceptar nuevos jugadores. Se conservan los inscritos, sus slots, las tarifas y los premios.', extra: { room_id: room.id, is_paused: !room.is_paused } })}>{room.is_paused ? 'Reanudar inscripciones' : 'Pausar inscripciones'}</button>}
              {room.status === 'open' && !room.is_paused && !directStart && <button className="btn" disabled={busy} onClick={() => act('close')}>Cerrar inscripciones</button>}
              {admin && ['open', 'closed'].includes(room.status) && (fullEdit
                ? <button type="button" className="btn" disabled={busy} onClick={() => setEditing(room)}>Editar sala</button>
                : <button type="button" className="btn" disabled={busy} onClick={() => setScheduleRoomId(room.id)}>Editar nombre y horario</button>)}
              {directStart && ['open', 'closed'].includes(room.status) && <button type="button" className="btn btn--primary" disabled={busy} onClick={() => setDialog({ action: 'start_direct', title: 'Iniciar partida', text: 'Se cerrarán las inscripciones y podrás cargar resultados. Revisa antes todas las solicitudes y los slots. Si falta alguna revisión, la sala conservará su estado actual.', extra: { room_id: room.id } })}>Iniciar partida</button>}
              {!directStart && room.status === 'closed' && <button className="btn btn--primary" disabled={busy} onClick={() => setDialog({ action: 'start', title: 'Iniciar partida' })}>Iniciar partida</button>}
              {room.status === 'playing' && <button className="btn btn--primary" disabled={busy} onClick={() => { if (resultsDirty) { setView('results'); toast.error('Guarda todos los resultados antes de finalizar.'); return } setDialog({ action: 'finish', title: 'Finalizar y fijar ganancias', text: 'Los resultados quedarán bloqueados y se generarán las ganancias pendientes.' }) }}>Finalizar partida</button>}
              {!['finished', 'cancelled'].includes(room.status) && <button className="btn btn--ghost tm-cancel" disabled={busy} onClick={() => setDialog({ action: 'cancel', title: 'Cancelar sala', reason: true, text: 'Se devolverán las inscripciones aprobadas. Esta sala ya no podrá jugarse.' })}>Cancelar sala</button>}
            </div>
          </section>
          <section className="card tm-participants"><div className="tm-tabs" role="tablist" aria-label="Gestión de la sala">{[['registrations', 'Inscripciones', people.length], ['results', 'Resultados', people.filter((p) => p.status === 'approved').length], ['payments', 'Pagos', payments.filter((p) => !p.paid_at).length]].map(([key, label, count]) => <button type="button" role="tab" aria-selected={view === key} className={view === key ? 'tm-tab tm-tab--active' : 'tm-tab'} key={key} onClick={() => setView(key)}>{label}<span>{count}</span></button>)}</div>
            <div className="solo-table-tools"><label className="field tm-search"><span className="sr-only">Buscar participante</span><input aria-label="Buscar participante" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar nickname, nombre o número…" /></label>
              {view === 'payments' && <label className="solo-payment-filter">Mostrar<select aria-label="Filtrar pagos" value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)}><option value="positive">Con importe</option><option value="pending">Por pagar</option><option value="all">Todos</option></select></label>}
              <div className="solo-export-actions"><button type="button" className="btn btn--sm" disabled={busy || !approved.length} title="Exportar WhatsApp de contacto de todos los aprobados (columna phone)" onClick={exportPhones}>Exportar Excel</button><button type="button" className="btn btn--sm" disabled={busy || !approved.length} title="Copiar slots, nicknames exactos y tarifas de todos los aprobados de esta sala" onClick={copyForAi}>Copiar para IA</button></div>
              {view === 'results' && <label className="solo-payment-filter">Ordenar<select aria-label="Ordenar resultados" value={resultOrder} onChange={(e) => setResultOrder(e.target.value)}><option value="position">Posición final del juego</option><option value="slot">Slot asignado</option></select></label>}
              {view === 'results' && approved.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => setImportRoomId(room.id)}>Importar resultados de IA</button>}
              {view === 'results' && room.status === 'playing' && <div className="solo-save-actions"><span role="status">{resultsDirty ? 'Cambios sin guardar' : 'Resultados guardados'}</span><button type="button" className="btn btn--primary" disabled={busy || !resultsDirty} onClick={saveResults}>{busy ? 'Guardando...' : 'Guardar todos los resultados'}</button></div>}
            </div>
            {view === 'registrations' && <><div key={tableKey} className="table-wrap solo-scroll-table" tabIndex={0} role="region" aria-label="Inscripciones de la sala"><table><thead><tr><th>Slot</th><th>Jugador</th><th>WhatsApp de contacto</th><th>Inscripción</th><th>Revisión</th></tr></thead><tbody>{visiblePeople.map((p) => <tr key={p.id}><td><span className="solo-slot">{p.slot != null ? `#${p.slot}` : "\u2014"}</span></td><td><div className="tm-player"><span className="tm-player-avatar">{p.nickname.slice(0, 2).toUpperCase()}</span><div><strong>{p.nickname}</strong><small title="Titular del comprobante de inscripción">{p.full_name}</small></div></div></td><td><div className="solo-contact-access"><strong>{p.whatsapp}</strong><SoloWhatsAppButton room={room} person={p} access={roomAccess} whatsappTarget={whatsappTarget} onConfirmClick={countConfirmation} onAccessClick={countAccess} /></div><small className="tm-cell-note">Yape para premios: {p.prize_yape_phone || 'No indicado'}</small><small className="tm-cell-note">{[p.institution?.trim(), p.professional_school?.trim()].filter(Boolean).join(' · ') || 'No indicado'}</small>{p.game_player_id && <small className="tm-cell-note">ID anterior: {p.game_player_id}</small>}</td><td>{badge(p.status)}<small className="tm-cell-note">{money(p.amount_due)}</small>{p.reason && <small className="tm-cell-note">{p.reason}</small>}</td><td><button type="button" className="btn btn--sm" disabled={busy} onClick={() => setDetailId(p.id)}>Ver detalle</button>{p.status === 'pending' && ['open', 'closed'].includes(room.status) && <div className="tm-row-actions"><button className="btn btn--sm btn--primary" disabled={busy} onClick={() => act('review', { registration_id: p.id, status: 'approved' })}>Aprobar</button>{[['rejected', 'Rechazar'], ['refund_pending', 'Devolver']].map(([status, label]) => <button key={status} className="btn btn--sm" disabled={busy} onClick={() => setDialog({ action: 'review', title: label, reason: true, extra: { registration_id: p.id, status } })}>{label}</button>)}</div>}</td></tr>)}</tbody></table></div>{visiblePeople.length === 0 && <div className="tm-empty"><h3>{people.length ? 'No encontramos ese jugador' : 'Aún no hay inscripciones'}</h3><p>{people.length ? 'Prueba otro nombre o nickname.' : 'Las solicitudes aparecerán aquí cuando los jugadores se inscriban.'}</p></div>}</>}
            {view === 'results' && <SoloResults key={tableKey} room={room} people={visiblePeople} results={room.status === 'playing' ? roomResults : resultById} busy={busy} onChange={changeResult} />}
            {view === 'payments' && <SoloPayments key={tableKey} room={room} payments={filteredPayments} totals={soloPaymentTotals(payments)} hasPayments={payments.length > 0} people={people} results={resultById} admin={admin} busy={busy} onPay={(payment) => setDialog({ action: 'pay', title: 'Registrar pago realizado', reference: true, extra: { payment_id: payment.id, room_id: room.id } })} />}
            {rowCount > 0 && <p className="solo-table-count">{rowCount} {view === 'payments' ? 'pagos' : 'participantes'}</p>}
          </section>
        </> : <section className="card tm-empty tm-room-placeholder"><span className="tm-empty-mark">FF</span><h2>{data.rooms.length ? 'Sin salas con este estado' : 'Prepara tu primera sala Solo'}</h2><p>Una entrada por jugador. Ganancias por kills y un bono para el Booyah.</p></section>}
      </div>
    </div>
    {importRoomId === room?.id && <SoloResultImport key={room.id} room={room} people={approved} hasDraft={Boolean(resultDrafts[room.id]) || approved.some((p) => resultById[p.id])} busy={busy} onClose={() => setImportRoomId('')} onImport={importResults} />}
    {scheduleRoom && <SoloScheduleForm key={scheduleRoom.id} room={scheduleRoom} busy={busy} onClose={() => setScheduleRoomId('')} onSave={saveSchedule} />}
    {detailPerson && detailRoom && <SoloParticipantDetail key={detailPerson.id} person={detailPerson} room={detailRoom} isAdmin={admin} hasResults={data.results.some((r) => r.registration_id === detailPerson.id)} hasPayments={data.payments.some((p) => p.registration_id === detailPerson.id)} busy={busy} onClose={() => setDetailId('')} onDelete={(confirmation) => deleteParticipant(detailPerson, detailRoom, confirmation)} onSavePhones={(values) => saveParticipantPhones(detailPerson, detailRoom, values)} />}
    {editing && <RoomForm room={editing.id ? editing : null} busy={busy} onClose={() => !busy && setEditing(null)} onSave={(values) => act(editing.id ? 'edit' : 'create', { ...values, ...(editing.id ? { room_id: editing.id } : {}) })} />}
    {dialog && <Modal title={dialog.title} onClose={() => !busy && setDialog(null)}><form onSubmit={(e) => { e.preventDefault(); act(dialog.action, { ...dialog.extra, ...Object.fromEntries(new FormData(e.currentTarget)) }) }}><p>{dialog.text || 'Confirma la operación para esta sala.'}</p>{dialogPayment && <div className="tm-payment-confirm"><SoloPaymentRecipient person={dialogRecipient} kind={dialogPayment.kind} /><p>Importe: <strong>{money(dialogPayment.amount)}</strong></p><p className="hint">Confirma el destinatario en Yape. Registra este pago solo cuando hayas realizado la transferencia.</p></div>}{dialog.warning && <p className="tm-notice">{dialog.warning}</p>}{dialog.confirmName && <label className="field">Escribe el nombre exacto: <strong>{dialog.confirmName}</strong><input key={dialog.extra.room_id} name="confirmation" autoComplete="off" required disabled={busy} onChange={(e) => e.target.setCustomValidity(e.target.value === dialog.confirmName ? '' : 'El nombre debe coincidir exactamente.')} /></label>}{dialog.reason && <label className="field">Motivo<input name="reason" required minLength={3} maxLength={500} /></label>}{dialog.reference && <label className="field">Referencia (opcional)<input name="reference" maxLength={300} /></label>}<div className="tm-actions">{dialog.action === 'delete' && <button type="button" className="btn" disabled={busy} onClick={() => setDialog(null)}>Volver</button>}<button className={`btn ${dialog.action === 'delete' ? 'tm-delete-confirm' : 'btn--primary'}`} disabled={busy}>{dialog.action === 'delete' ? (busy ? 'Eliminando…' : 'Eliminar sala') : 'Confirmar'}</button></div></form></Modal>}
  </div>
}
