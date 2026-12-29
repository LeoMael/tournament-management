import WhatsAppLink from '../../shared/components/WhatsAppLink'
import { useWhatsAppTarget } from '../../shared/lib/whatsappPreference'
import { Link } from 'react-router-dom'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../shared/lib/supabaseClient'
import { useAuth } from '../../app/context/AuthContext'
import { useToast } from '../../app/context/ToastContext'
import { ErrorBox, Modal, PageHeader, Spinner, StatusBadge } from '../../shared/components/ui'
import { dateTime, GAME_LABEL, money, STATUS_LABEL, whatsappUrl } from '../../shared/lib/format'
import { downloadCsv } from '../../shared/lib/csv'
import { publicUrl, removeFile, signedReceiptUrl, uploadFile } from '../../shared/lib/storage'
import TeamLogo from '../../shared/components/TeamLogo'
import TeamConfirmationButton from './components/TeamConfirmationButton'
import TeamListVisibility from './components/TeamListVisibility'
import TeamRoster from './components/TeamRoster'
import TeamAssignmentButton from './components/TeamAssignmentButton'
import { useTeamAssignments } from './lib/useTeamAssignments'
import { useRegistrations } from './lib/useRegistrations'
import { prepareTeamLogoZip, saveLogoDownload, teamLogoFilename } from '../../shared/lib/teamLogoExports'
import { canToggleGuest, isGuestTeam } from './lib/guestTeam'
import AdminTeamRegistration from './components/AdminTeamRegistration'
import DashboardSummary from './components/DashboardSummary'
import './Registrations.css'

const institutionLabel = (r) => [r.institution === 'UNAP' ? 'UNAP' : r.other_institution ?? 'Otra', r.professional_school].filter(Boolean).join(' · ')

const OBS_PRESETS = ['No adjuntó comprobante', 'Comprobante ilegible', 'Monto incorrecto', 'Pago no figura en Yape', 'Datos del roster incompletos']

const shortDate = (iso) => {
  const d = new Date(iso)
  return (
    <span className="date-cell">
      <span>{d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }).replace(/\./g, '')}</span>
      <small>{d.toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit' })}</small>
    </span>
  )
}

function useReview(onChanged) {
  const { user } = useAuth()
  const toast = useToast()
  return useCallback(async (reg, status, rejectionReason = null) => {
    const { error } = await supabase.from('registrations').update({
      status, rejection_reason: rejectionReason,
      reviewed_by: status === 'pending' ? null : user.id,
      reviewed_at: status === 'pending' ? null : new Date().toISOString(),
      withdrawn_at: null, withdrawal_reason: null,
    }).eq('id', reg.id)
    if (error) { toast.error(error.message); return false }
    toast.success(`${reg.team_name}: ${STATUS_LABEL[status].toLowerCase()}.`)
    onChanged()
    return true
  }, [user, toast, onChanged])
}

function Detail({ reg, gamePrice, startRejecting = false, onReview, onClose, onChanged, whatsappTarget = 'web' }) {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const [players, setPlayers] = useState(null)
  const [receipt, setReceipt] = useState({ url: null, error: null })
  const [busy, setBusy] = useState(false)
  const [rejecting, setRejecting] = useState(startRejecting)
  const [reason, setReason] = useState('')
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState(reg.observation ?? '')
  const [savedNote, setSavedNote] = useState(reg.observation ?? '')
  const [imgBroken, setImgBroken] = useState(false)
  const [downloadingLogo, setDownloadingLogo] = useState(false)
  const [edit, setEdit] = useState({ team_name: reg.team_name, captain_name: reg.captain_name, captain_whatsapp: reg.captain_whatsapp, prize_yape_phone: reg.prize_yape_phone ?? '' })
  const isPdf = reg.receipt_path?.endsWith('.pdf')
  const individualPayments = reg.registration_origin === 'individual'
  // El logo se guarda aquí para mostrar al instante el que se agregue o cambie.
  const [logoPath, setLogoPath] = useState(reg.logo_path)
  const logo = publicUrl('team-logos', logoPath)
  const logoInput = useRef(null)
  // Equipo invitado: entra gratis (monto S/ 0.00) y no suma a la recaudación ni al balance.
  const [amountDue, setAmountDue] = useState(reg.amount_due)
  const guest = isGuestTeam({ ...reg, amount_due: amountDue }, gamePrice)

  useEffect(() => {
    let active = true
    supabase.from('players').select('*').eq('registration_id', reg.id).order('slot')
      .then(({ data }) => active && setPlayers(data ?? []))
    if (reg.receipt_path) signedReceiptUrl(reg.receipt_path)
      .then((url) => active && setReceipt({ url, error: null }))
      .catch((e) => active && setReceipt({ url: null, error: e.message }))
    return () => { active = false }
  }, [reg.id, reg.receipt_path])

  const setStatus = async (status, rejection_reason = null) => {
    setBusy(true)
    const ok = await onReview(reg, status, rejection_reason)
    setBusy(false)
    if (ok) onClose()
  }

  const saveNote = async () => {
    setBusy(true)
    const value = note.trim() || null
    const { error } = await supabase.from('registrations').update({ observation: value }).eq('id', reg.id)
    setBusy(false)
    if (error) {
      return toast.error(error.message.includes('observation') ? 'Falta ejecutar la migración 004_observations.sql en Supabase.' : error.message)
    }
    setSavedNote(value ?? '')
    setNote(value ?? '')
    toast.success(value ? 'Observación guardada.' : 'Observación eliminada.')
    onChanged()
  }

  const saveEdit = async () => {
    const wa = edit.captain_whatsapp.replace(/\D/g, '')
    const yape = edit.prize_yape_phone.trim()
    if (!Object.hasOwn(reg, 'prize_yape_phone')) return toast.error('Aplica la migración 025 antes de editar estos datos.')
    if (edit.team_name.trim().length < 3 || edit.captain_name.trim().length < 3 || !/^\d{8,15}$/.test(wa)) {
      return toast.error('Datos inválidos.')
    }
    if (!/^\d{8,15}$/.test(yape)) return toast.error('Yape para premios inválido: usa de 8 a 15 dígitos sin espacios ni separadores.')
    setBusy(true)
    const { error } = await supabase.from('registrations').update({
      team_name: edit.team_name.trim(), captain_name: edit.captain_name.trim(), captain_whatsapp: wa, prize_yape_phone: yape,
    }).eq('id', reg.id)
    setBusy(false)
    if (error) return toast.error(error.code === '23505' ? 'Ya existe un equipo con ese nombre.' : error.message)
    toast.success('Datos actualizados.')
    onChanged()
    onClose()
  }

  const copyPrizeYape = async () => {
    if (!/^[0-9]{8,15}$/.test(reg.prize_yape_phone ?? '')) return
    try { await navigator.clipboard.writeText(reg.prize_yape_phone); toast.success('Yape para premios copiado.') }
    catch { toast.error('No se pudo copiar. Selecciona el número para copiarlo manualmente.') }
  }

  // Sube el nuevo logo, lo asigna al equipo y recién entonces borra el anterior.
  const changeLogo = async (event) => {
    const input = event.target, file = input.files?.[0]
    input.value = ''
    if (!file || busy || !isAdmin) return
    if (logoPath && !window.confirm(`¿Reemplazar el logo actual de "${reg.team_name}"?`)) return
    setBusy(true)
    let uploaded = null
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Formato no permitido (PNG, JPG o WEBP).')
      uploaded = await uploadFile('team-logos', file)
      let query = supabase.from('registrations').update({ logo_path: uploaded }).eq('id', reg.id)
      query = logoPath ? query.eq('logo_path', logoPath) : query.is('logo_path', null)
      const { data, error } = await query.select('id, logo_path').maybeSingle()
      if (error) throw new Error(error.message)
      if (!data) throw new Error('El logo de este equipo cambió mientras tanto. Cierra y vuelve a abrir el equipo.')
      const previous = logoPath
      setLogoPath(data.logo_path); uploaded = null
      if (previous) await removeFile('team-logos', previous)
      toast.success(previous ? 'Logo cambiado.' : 'Logo agregado.')
      onChanged()
    } catch (problem) {
      if (uploaded) await removeFile('team-logos', uploaded)
      toast.error(problem.message || 'No se pudo guardar el logo.')
    } finally { setBusy(false) }
  }

  const toggleGuest = async () => {
    if (busy || !isAdmin || !canToggleGuest(reg, gamePrice)) return
    const next = guest ? Number(gamePrice) : 0
    const question = guest
      ? `¿Quitar el beneficio de equipo invitado a "${reg.team_name}"? Su monto volverá a ${money(next)} (tarifa actual de ${GAME_LABEL[reg.game_key]}) y se sumará a la recaudación.`
      : `¿Marcar a "${reg.team_name}" como equipo invitado? Entrará gratis: su monto quedará en S/ 0.00 y no se sumará a la recaudación ni al balance.`
    if (!window.confirm(question)) return
    setBusy(true)
    try {
      const { data, error } = await supabase.from('registrations').update({ amount_due: next })
        .eq('id', reg.id).eq('amount_due', amountDue).select('id, amount_due').maybeSingle()
      if (error) throw new Error(error.message)
      if (!data) throw new Error('El monto de este equipo cambió mientras tanto. Cierra y vuelve a abrir el equipo.')
      setAmountDue(data.amount_due)
      toast.success(guest ? 'El equipo ya no es invitado.' : 'Equipo marcado como invitado.')
      onChanged()
    } catch (problem) { toast.error(problem.message || 'No se pudo actualizar el equipo.') }
    finally { setBusy(false) }
  }

  const downloadLogo = async () => {
    if (!logo || downloadingLogo) return
    setDownloadingLogo(true)
    try {
      const response = await fetch(logo)
      if (!response.ok) throw new Error('No se pudo descargar el logo. Comprueba que el archivo siga disponible.')
      const blob = await response.blob()
      if (!blob.size) throw new Error('El logo está vacío.')
      saveLogoDownload(blob, teamLogoFilename(reg, blob.type))
    } catch (problem) { toast.error(problem.message || 'No se pudo descargar el logo. Inténtalo de nuevo.') }
    finally { setDownloadingLogo(false) }
  }

  const remove = async () => {
    if (!window.confirm(`¿Eliminar definitivamente la inscripción de "${reg.team_name}"? Esta acción no se puede deshacer.`)) return
    setBusy(true)
    const { error } = await supabase.from('registrations').delete().eq('id', reg.id)
    if (error) { setBusy(false); return toast.error(error.message) }
    await Promise.all([removeFile('receipts', reg.receipt_path), removeFile('team-logos', logoPath)])
    setBusy(false)
    toast.success('Inscripción eliminada.')
    onChanged()
    onClose()
  }


  const footer = (
    <>
      {rejecting && (
        <label className="field" style={{ width: '100%' }}><span>Motivo del rechazo (solo lo ve la organización)</span>
          <textarea rows={2} maxLength={300} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
      )}
      <div className="foot-actions">
        {reg.status !== 'approved' && !rejecting && <button className="btn btn--ok" disabled={busy} onClick={() => setStatus('approved')} type="button">Aprobar</button>}
        {reg.status !== 'rejected' && !rejecting && <button className="btn btn--bad" disabled={busy} onClick={() => setRejecting(true)} type="button">Rechazar</button>}
        {rejecting && <button className="btn btn--bad" disabled={busy || reason.trim().length < 3} onClick={() => setStatus('rejected', reason.trim())} type="button">Confirmar rechazo</button>}
        {rejecting && <button className="btn" onClick={() => setRejecting(false)} type="button">Cancelar</button>}
        {reg.status !== 'pending' && !rejecting && <button className="btn" disabled={busy} onClick={() => setStatus('pending')} type="button">Volver a pendiente</button>}
        {!individualPayments && !editing && !rejecting && <button className="btn" onClick={() => setEditing(true)} type="button">Editar datos</button>}
        {isAdmin && !individualPayments && <button className="btn btn--ghost" disabled={busy} onClick={remove} type="button" style={{ marginLeft: 'auto' }}>Eliminar</button>}
      </div>
    </>
  )

  return (
    <Modal title={reg.team_name} onClose={onClose} footer={footer} wide className="registration-detail">
      <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
        {logo && <TeamLogo logo={logo} className="logo-thumb" />}
        {logo && <button className="btn btn--sm" type="button" disabled={busy || downloadingLogo} onClick={downloadLogo}>{downloadingLogo ? 'Descargando…' : 'Descargar logo'}</button>}
        {!logo && <small className="hint">Sin logo registrado</small>}
        {isAdmin && !individualPayments && <>
          <button className="btn btn--sm" type="button" disabled={busy} onClick={() => logoInput.current?.click()}>{logo ? 'Cambiar logo' : 'Agregar logo'}</button>
          <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={changeLogo} />
        </>}
        <span className={`tag tag--${reg.game_key}`}>{GAME_LABEL[reg.game_key]}</span>
        <StatusBadge status={reg.status} />
        {guest && <span className="tag tag--guest">Invitado · sin pago</span>}
        <strong>{money(amountDue)}</strong>
        {isAdmin && canToggleGuest(reg, gamePrice) && <button className="btn btn--sm" type="button" disabled={busy} onClick={toggleGuest}
          title={guest ? 'Vuelve a cobrar la tarifa actual del juego' : 'Entra gratis: monto S/ 0.00, no suma a la recaudación ni al balance'}>{guest ? 'Quitar invitado' : 'Marcar como invitado'}</button>}
      </div>

      {editing ? (
        <div className="form-row">
          <label className="field"><span>Equipo</span><input value={edit.team_name} maxLength={40} onChange={(e) => setEdit({ ...edit, team_name: e.target.value })} /></label>
          <label className="field"><span>Titular del comprobante</span><input value={edit.captain_name} maxLength={80} onChange={(e) => setEdit({ ...edit, captain_name: e.target.value })} /></label>
          <label className="field"><span>WhatsApp de contacto</span><input type="tel" inputMode="numeric" value={edit.captain_whatsapp} maxLength={15} onChange={(e) => setEdit({ ...edit, captain_whatsapp: e.target.value })} /></label>
          <label className="field"><span>Yape para premios</span><input type="tel" inputMode="numeric" value={edit.prize_yape_phone} maxLength={15} onChange={(e) => setEdit({ ...edit, prize_yape_phone: e.target.value })} /></label>
          <div style={{ display: 'flex', gap: '.5rem', alignItems: 'end' }}>
            <button className="btn btn--primary" disabled={busy} onClick={saveEdit} type="button">Guardar</button>
            <button className="btn" onClick={() => setEditing(false)} type="button">Cancelar</button>
          </div>
        </div>
      ) : (
        <dl className="kv">
          <dt>{individualPayments ? 'Capitán' : 'Titular del comprobante'}</dt><dd>{reg.captain_name}</dd>
          <dt>WhatsApp de contacto</dt><dd>{reg.captain_whatsapp} · <WhatsAppLink href={whatsappUrl(reg.captain_whatsapp)}>Abrir chat ↗</WhatsAppLink>{reg.status === 'approved' && !rejecting && <div className="row-actions" style={{ marginTop: 8 }}><TeamConfirmationButton reg={reg} busy={busy} whatsappTarget={whatsappTarget} /></div>}</dd>
          <dt>Yape para premios</dt><dd>{reg.prize_yape_phone || 'No indicado'} {/^[0-9]{8,15}$/.test(reg.prize_yape_phone ?? '') && <button type="button" className="btn btn--sm" onClick={copyPrizeYape}>Copiar número</button>}</dd>
          <dt>Institución</dt><dd>{institutionLabel(reg)}</dd>
          <dt>Registrado</dt><dd>{dateTime(reg.created_at)}</dd>
          {reg.rejection_reason && (<><dt>Motivo rechazo</dt><dd>{reg.rejection_reason}</dd></>)}
        </dl>
      )}
      {!individualPayments && <p className="hint">El titular del comprobante es quien pagó la inscripción; no identifica necesariamente al titular del Yape receptor. WhatsApp y Yape se corrigen por separado.</p>}

      <TeamRoster registration={reg} players={players} canEdit={isAdmin && !editing && !rejecting} busy={busy} onBusyChange={setBusy} onPlayersChange={setPlayers} onChanged={onChanged} />

      <div>
        <h3>Comprobante de pago</h3>
        {individualPayments ? <p>Pagos individuales. <Link to="/individuales">Gestionar inscripciones individuales</Link></p> : !reg.receipt_path ? <p>Sin comprobante.</p> : !receipt.url && !receipt.error && <Spinner />}
        {receipt.url && !imgBroken && (isPdf
          ? <iframe className="receipt-frame" title="Comprobante PDF" src={receipt.url} sandbox="" />
          : <img className="receipt" src={receipt.url} alt="Comprobante de pago" onError={() => setImgBroken(true)} />)}
        {receipt.url && !imgBroken && <p className="hint"><a href={receipt.url} target="_blank" rel="noopener noreferrer">Abrir en pestaña nueva ↗</a> (enlace válido 60 s)</p>}
        {(receipt.error || imgBroken) && (
          <div className="no-image">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-8 8M3 3l18 18" /></svg>
            <strong>Este equipo no trae imagen de comprobante</strong>
            {savedNote
              ? <p className="no-image-note"><span>Lo observado</span>{savedNote}</p>
              : <p className="hint">No hay observaciones. Anota qué ocurrió abajo.</p>}
          </div>
        )}
      </div>

      <div>
        <h3>Observaciones</h3>
        <div className="chips" role="group" aria-label="Observaciones frecuentes">
          {OBS_PRESETS.map((text) => (
            <button key={text} type="button" className="chip" onClick={() => setNote((n) => (n.includes(text) ? n : (n ? `${n}. ` : '') + text))}>{text}</button>
          ))}
        </div>
        <textarea rows={3} maxLength={500} placeholder="Escribe lo observado en esta inscripción…" aria-label="Observaciones" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="note-actions">
          <span className="hint">{note.length}/500</span>
          <button type="button" className="btn btn--sm" disabled={busy || note.trim() === savedNote} onClick={saveNote}>Guardar observación</button>
        </div>
      </div>

    </Modal>
  )
}

export default function Registrations() {
  const { isAdmin } = useAuth()
  const [registering, setRegistering] = useState(false)
  const [downloadingLogos, setDownloadingLogos] = useState(false)
  const [logoReport, setLogoReport] = useState('')
  const toast = useToast()
  const [selected, setSelected] = useState(null)
  const [filters, setFilters] = useState({ game: '', status: '', q: '' })
  const [busyId, setBusyId] = useState(null)
  // Tarifa de cada juego, para reconocer a los equipos invitados (monto S/ 0.00).
  const [gamePrices, setGamePrices] = useState({})
  useEffect(() => {
    let active = true
    supabase.from('games').select('key, price').then(({ data }) => {
      if (active && data) setGamePrices(Object.fromEntries(data.map((g) => [g.key, Number(g.price)])))
    })
    return () => { active = false }
  }, [])
  const [whatsappTarget, changeWhatsAppTarget] = useWhatsAppTarget()
  const { rows, error, refresh: load } = useRegistrations(Boolean(selected) || busyId !== null)
  const assignments = useTeamAssignments(rows?.[0]?.edition_id)

  const review = useReview(load)

  const quickApprove = async (r) => {
    if (!window.confirm(`¿Aprobar a "${r.team_name}"? Confirma que ya verificaste el comprobante de pago.`)) return
    setBusyId(r.id)
    await review(r, 'approved')
    setBusyId(null)
  }

  const counts = useMemo(() => {
    const all = rows ?? []
    const byGame = (g) => all.filter((r) => !g || r.game_key === g)
    const inGame = byGame(filters.game)
    return {
      game: { '': all.length, mlbb: byGame('mlbb').length, ff: byGame('ff').length },
      status: { '': inGame.length, pending: inGame.filter((r) => r.status === 'pending').length, approved: inGame.filter((r) => r.status === 'approved').length, rejected: inGame.filter((r) => r.status === 'rejected').length, withdrawn: inGame.filter((r) => r.status === 'withdrawn').length },
    }
  }, [rows, filters.game])

  const visible = useMemo(() => {
    if (!rows) return []
    const q = filters.q.trim().toLowerCase()
    return rows.filter((r) =>
      (!filters.game || r.game_key === filters.game) &&
      (!filters.status || r.status === filters.status) &&
      (!q || r.team_name.toLowerCase().includes(q) || r.captain_name.toLowerCase().includes(q) || r.captain_whatsapp.includes(q) || (r.prize_yape_phone ?? '').includes(q)))
  }, [rows, filters])

  const exportCsv = async () => {
    const ids = visible.map((r) => r.id)
    const { data: players } = await supabase.from('players').select('*').in('registration_id', ids).order('slot')
    const byReg = new Map()
    ;(players ?? []).forEach((p) => byReg.set(p.registration_id, [...(byReg.get(p.registration_id) ?? []), p]))
    downloadCsv(`inscripciones-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Equipo', 'Juego', 'Estado', 'Monto', 'Nombre registrado', 'WhatsApp de contacto', 'Yape para premios', 'Institución', 'Fecha', 'Roster'],
      visible.map((r) => [
        r.team_name, GAME_LABEL[r.game_key], STATUS_LABEL[r.status], r.amount_due, r.captain_name, r.captain_whatsapp, r.prize_yape_phone ?? '',
        institutionLabel(r), dateTime(r.created_at),
        (byReg.get(r.id) ?? []).map((p) => `${p.nickname} (${p.game_player_id}${p.server_id ? `/${p.server_id}` : ''})`).join(' | '),
      ]))
  }

  const exportLogos = async () => {
    if (downloadingLogos) return
    const teams = [...visible], game = filters.game
    setDownloadingLogos(true); setLogoReport('')
    try {
      const result = await prepareTeamLogoZip(teams, async (team) => {
        const response = await fetch(publicUrl('team-logos', team.logo_path), { signal: AbortSignal.timeout(20000) })
        if (!response.ok) throw new Error('Logo no disponible')
        return response.blob()
      })
      setLogoReport(`${result.included} logos preparados · ${result.omitted.length} equipos sin logo · ${result.failed.length} archivos no descargados. Según los filtros al iniciar la descarga.`)
      if (!result.bytes) { toast.error('No hay logos disponibles para descargar con estos filtros.'); return }
      saveLogoDownload(new Blob([result.bytes], { type: 'application/zip' }), `logos-${game === 'ff' ? 'FF' : game === 'mlbb' ? 'MLBB' : 'equipos'}.zip`)
    } catch (problem) { toast.error(problem.message || 'No se pudo preparar el ZIP de logos.') }
    finally { setDownloadingLogos(false) }
  }

  if (error && !rows) return <><ErrorBox error={error} /><button type="button" className="btn" onClick={load}>Reintentar</button></>
  if (!rows) return <Spinner />
  return (
    <section className="registrations-page" aria-label="Equipos inscritos">
      <PageHeader eyebrow="Inscripciones" title="Equipos inscritos" subtitle={`${visible.length} de ${rows.length} equipos`}
        actions={<div className="row-actions"><button className="btn" type="button" disabled={!visible.length || downloadingLogos} onClick={exportLogos} title="Descargar los logos de los equipos visibles, separados por juego">{downloadingLogos ? 'Preparando ZIP…' : 'Descargar logos ZIP'}</button><button className="btn" onClick={exportCsv} type="button" disabled={!visible.length}>Exportar CSV</button>{isAdmin && <button className="btn btn--primary" type="button" onClick={() => setRegistering(true)} title="Inscribe un equipo desde el panel, sin fecha límite. Entra ya aprobado.">Inscribir equipo</button>}</div>} />
      <DashboardSummary refreshKey={rows} />
      {logoReport && <p className="hint" role="status">{logoReport}</p>}
      {error && <div><ErrorBox error={`No se pudo actualizar la lista: ${error}. Se conservan los últimos datos cargados.`} /><button type="button" className="btn btn--sm" onClick={load}>Reintentar</button></div>}
      {assignments.error && <div><ErrorBox error={assignments.error} /><button type="button" className="btn btn--sm" onClick={assignments.refresh}>Reintentar asignaciones</button></div>}
      <TeamListVisibility />
      <div className="filter-bar">
        <span className="hint">Abrir WhatsApp en:</span>
        <div className="seg" role="group" aria-label="Dónde abrir las confirmaciones de WhatsApp">
          {[['app', 'Aplicación instalada'], ['web', 'Navegador']].map(([value, label]) => <button key={value} type="button" className={`seg-btn ${whatsappTarget === value ? 'seg-btn--on' : ''}`} aria-pressed={whatsappTarget === value} onClick={() => changeWhatsAppTarget(value)}>{label}</button>)}
        </div>
        <small className="hint">Para MLBB y Free Fire. Tú confirmas el envío en WhatsApp.{whatsappTarget === 'app' && ' Si no abre la aplicación, elige Navegador.'}</small>
      </div>
      <div className="filter-bar">
        <input aria-label="Buscar" placeholder="Buscar equipo, capitán o WhatsApp…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        <div className="seg" role="group" aria-label="Juego">
          {[['', 'Todos'], ['mlbb', 'MLBB'], ['ff', 'Free Fire']].map(([value, label]) => (
            <button key={value} type="button" className={`seg-btn ${filters.game === value ? 'seg-btn--on' : ''}`} aria-pressed={filters.game === value} onClick={() => setFilters({ ...filters, game: value })}>
              {label}<span className="seg-count">{counts.game[value]}</span>
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="Estado">
          {[['', 'Todos'], ['pending', 'Pendientes'], ['approved', 'Aprobados'], ['rejected', 'Rechazados'], ['withdrawn', 'Retirados']].map(([value, label]) => (
            <button key={value} type="button" className={`seg-btn seg-btn--${value || 'all'} ${filters.status === value ? 'seg-btn--on' : ''}`} aria-pressed={filters.status === value} onClick={() => setFilters({ ...filters, status: value })}>
              {label}<span className="seg-count">{counts.status[value]}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="table-wrap registrations-table">
        <table className="table-nowrap table-lg">
          <thead><tr><th></th><th>Equipo</th><th>Juego</th><th className="col-captain">Capitán</th><th>Estado</th><th className="num">Monto</th><th>Fecha</th><th className="th-actions">Acciones</th></tr></thead>
          <tbody>
            {visible.map((r) => {
              const logo = publicUrl('team-logos', r.logo_path)
              return (
                <tr key={r.id}>
                  <td className="registration-logo">{logo ? <TeamLogo logo={logo} className="logo-thumb" loading="lazy" /> : <div className="logo-thumb logo-thumb--empty" aria-hidden="true">{r.team_name[0]}</div>}</td>
                  <td className="registration-team">
                    <div className="team-cell">
                      <span>{r.team_name}</span>
                      {r.observation && <span className="obs-line" title={r.observation}>{r.observation}</span>}
                    </div>
                  </td>
                  <td className="registration-game"><span className={`tag tag--${r.game_key}`}>{GAME_LABEL[r.game_key]}</span></td>
                  <td className="col-captain" data-label="Nombre registrado">{r.captain_name}</td>
                  <td className="registration-status"><StatusBadge status={r.status} /></td>
                  <td className="num registration-amount" data-label="Monto">{money(r.amount_due)}{isGuestTeam(r, gamePrices[r.game_key]) && <> <span className="tag tag--guest">Invitado</span></>}</td>
                  <td className="registration-date" data-label="Inscrito">{shortDate(r.created_at)}</td>
                  <td className="registration-actions">
                    <div className="row-actions row-actions--end">
                      <button className="btn btn--sm" onClick={() => setSelected({ reg: r })} type="button">Ver</button>
                      <span className="row-actions registration-confirmation"><TeamConfirmationButton reg={r} busy={busyId === r.id} whatsappTarget={whatsappTarget} label="Confirmar" refreshCounter={false} /></span>
                      <TeamAssignmentButton registration={r} assignments={assignments} whatsappTarget={whatsappTarget} busy={busyId === r.id} />
                      {r.status !== 'approved' && <button className="btn btn--sm btn--ok" disabled={busyId === r.id} onClick={() => quickApprove(r)} type="button">Aprobar</button>}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {visible.length === 0 && <p className="empty">No hay inscripciones con esos filtros.</p>}
      </div>
      {registering && <AdminTeamRegistration onClose={() => setRegistering(false)} onCreated={load} />}
      {selected && <Detail key={`${selected.reg.id}-${selected.reject ? 'r' : 'v'}`} reg={selected.reg} gamePrice={gamePrices[selected.reg.game_key]} startRejecting={Boolean(selected.reject)} onReview={review} onClose={() => setSelected(null)} onChanged={load} whatsappTarget={whatsappTarget} />}
    </section>
  )
}
