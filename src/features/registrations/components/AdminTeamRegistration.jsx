import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'
import { useAuth } from '../../../app/context/AuthContext'
import { useToast } from '../../../app/context/ToastContext'
import { ErrorBox, Modal, Spinner } from '../../../shared/components/ui'
import { money } from '../../../shared/lib/format'
import { removeFile, uploadFile } from '../../../shared/lib/storage'
import { DEFAULT_PHONE_COUNTRY, PHONE_COUNTRIES, phoneCountry } from '../lib/teamPhone'
import { buildAdminTeam, emptyPlayers, playerRole } from '../lib/adminTeamRegistration'
import { guestReceiptImage } from '../lib/guestReceiptImage'

const friendlyError = (problem) => {
  const text = problem?.message || ''
  if (problem?.code === '23505' || /registrations_team_unique|duplicate key/i.test(text)) return 'Ya existe un equipo con ese nombre en este juego.'
  if (/cupos/i.test(text)) return 'El juego ya llegó a su cupo máximo de equipos. Súbelo en Configuración → Juegos si quieres inscribir uno más.'
  return text || 'No se pudo inscribir el equipo.'
}

// Inscribe un equipo desde el panel, sin importar la fecha límite. Entra ya aprobado.
export default function AdminTeamRegistration({ onClose, onCreated }) {
  const { user } = useAuth()
  const toast = useToast()
  const [games, setGames] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    game: '', teamName: '', captainName: '', whatsappCountry: DEFAULT_PHONE_COUNTRY, whatsapp: '',
    sameYape: false, yape: '', institution: '', guest: false, players: [],
  })
  const [logo, setLogo] = useState(null)
  const [receipt, setReceipt] = useState(null)
  const set = (key, value) => setForm((old) => ({ ...old, [key]: value }))

  useEffect(() => {
    let active = true
    supabase.from('games').select('key, name, price, starters, substitutes, max_teams').order('key').then(({ data, error: problem }) => {
      if (!active) return
      if (problem) setError(problem.message)
      else setGames(data ?? [])
    })
    return () => { active = false }
  }, [])

  const game = useMemo(() => games?.find((g) => g.key === form.game) ?? null, [games, form.game])
  const starters = Number(game?.starters) || 0
  const isPeru = form.whatsappCountry === 'PE'
  const country = phoneCountry(form.whatsappCountry)

  const chooseGame = (key) => {
    const next = games.find((g) => g.key === key)
    setForm((old) => ({ ...old, game: key, players: emptyPlayers(next) }))
    setError('')
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    let data
    try {
      data = buildAdminTeam({ game, form })
      if (!form.guest && !receipt) throw new Error('Adjunta el comprobante de pago, o marca «Equipo invitado (sin pago)».')
    } catch (problem) { setError(problem.message); return }
    setBusy(true); setError('')
    const uploaded = []
    let createdId = null
    try {
      const logoPath = logo ? await uploadFile('team-logos', logo) : null
      if (logoPath) uploaded.push(['team-logos', logoPath])
      const receiptFile = form.guest ? await guestReceiptImage({ teamName: data.registration.team_name, gameName: game.name }) : receipt
      const receiptPath = await uploadFile('receipts', receiptFile, { allowPdf: true })
      uploaded.push(['receipts', receiptPath])
      const { data: saved, error: problem } = await supabase.from('registrations').insert({
        ...data.registration, logo_path: logoPath, receipt_path: receiptPath,
        reviewed_by: user.id, reviewed_at: new Date().toISOString(),
      }).select('id').single()
      if (problem) throw problem
      createdId = saved.id
      if (data.players.length) {
        const { error: playersProblem } = await supabase.from('players').insert(data.players.map((p) => ({ ...p, registration_id: createdId })))
        if (playersProblem) throw playersProblem
      }
      toast.success(`${data.registration.team_name} inscrito y aprobado${form.guest ? ' como equipo invitado' : ''}.`)
      onCreated()
      onClose()
    } catch (problem) {
      // Deshace lo que se alcanzó a guardar para no dejar equipos a medias ni archivos sueltos.
      if (createdId) await supabase.from('registrations').delete().eq('id', createdId)
      await Promise.all(uploaded.map(([bucket, path]) => removeFile(bucket, path)))
      setError(friendlyError(problem))
    } finally { setBusy(false) }
  }

  const footer = <div className="row-actions" style={{ width: '100%' }}>
    <span className="hint">El equipo entra ya aprobado. Esta inscripción no tiene fecha límite.</span>
    <button className="btn" type="button" disabled={busy} onClick={onClose} style={{ marginLeft: 'auto' }}>Cancelar</button>
    <button className="btn btn--primary" type="submit" form="admin-team-registration" disabled={busy || !game}>{busy ? 'Inscribiendo…' : 'Inscribir equipo'}</button>
  </div>

  return (
    <Modal title="Inscribir equipo" onClose={busy ? () => {} : onClose} footer={footer} wide>
      {!games ? (error ? <ErrorBox error={error} /> : <Spinner />) : (
        <form id="admin-team-registration" className="admin-team-form" onSubmit={submit} noValidate>
          <div className="seg" role="group" aria-label="Juego">
            {games.map((g) => <button key={g.key} type="button" className={`seg-btn ${form.game === g.key ? 'seg-btn--on' : ''}`} aria-pressed={form.game === g.key} disabled={busy} onClick={() => chooseGame(g.key)}>{g.name} · {money(g.price)}</button>)}
          </div>
          {!game ? <p className="hint">Elige el juego para continuar.</p> : <>
            <div className="grid grid--2">
              <label className="field"><span>Nombre del equipo *</span><input value={form.teamName} maxLength={40} disabled={busy} onChange={(e) => set('teamName', e.target.value)} /></label>
              <label className="field"><span>Capitán o titular del comprobante *</span><input value={form.captainName} maxLength={80} disabled={busy} onChange={(e) => set('captainName', e.target.value)} /></label>
              <div className="field"><span>WhatsApp de contacto *</span>
                <div className="admin-team-phone">
                  <select aria-label="País del WhatsApp" value={form.whatsappCountry} disabled={busy} onChange={(e) => setForm((old) => ({ ...old, whatsappCountry: e.target.value, sameYape: e.target.value === 'PE' && old.sameYape }))}>
                    {PHONE_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.dial ? `${c.name} +${c.dial}` : c.name}</option>)}
                  </select>
                  <input type="tel" aria-label="Número de WhatsApp" placeholder={`Ej.: ${country.example}`} maxLength={isPeru ? 12 : 20} value={form.whatsapp} disabled={busy} onChange={(e) => set('whatsapp', e.target.value)} />
                </div>
              </div>
              <div className="field"><span>Yape para premios (Perú) *</span>
                {isPeru && <label className="check-inline"><input type="checkbox" checked={form.sameYape} disabled={busy} onChange={(e) => set('sameYape', e.target.checked)} /> Mismo número que el WhatsApp</label>}
                {!(isPeru && form.sameYape) && <input type="tel" placeholder="Ej.: 912345678" maxLength={12} value={form.yape} disabled={busy} onChange={(e) => set('yape', e.target.value)} />}
                {!isPeru && <small className="hint">Yape solo funciona con números de Perú: usa el Yape de un integrante peruano.</small>}
              </div>
              <label className="field"><span>Institución (opcional)</span><input value={form.institution} maxLength={120} placeholder="Ej.: UNAP" disabled={busy} onChange={(e) => set('institution', e.target.value)} /></label>
              <label className="field"><span>Logo (opcional)</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => setLogo(e.target.files?.[0] ?? null)} /></label>
            </div>

            <h3 style={{ fontSize: '.9rem', margin: '1rem 0 .5rem' }}>Jugadores</h3>
            <div className="grid grid--2">
              {form.players.map((nickname, i) => <label className="field" key={i}><span>{playerRole(i, starters)} (opcional)</span>
                <input value={nickname} maxLength={100} placeholder="Nickname exacto del juego" disabled={busy}
                  onChange={(e) => setForm((old) => ({ ...old, players: old.players.map((p, j) => (j === i ? e.target.value : p)) }))} /></label>)}
            </div>

            <h3 style={{ fontSize: '.9rem', margin: '1rem 0 .5rem' }}>Pago</h3>
            <label className="check-inline"><input type="checkbox" checked={form.guest} disabled={busy} onChange={(e) => set('guest', e.target.checked)} /> <strong>Equipo invitado (sin pago)</strong>: entra gratis con S/ 0.00 y no suma a la recaudación.</label>
            {form.guest
              ? <p className="hint">Como comprobante se guardará una imagen automática que dice «Inscrito por la organización · Equipo invitado · sin pago».</p>
              : <label className="field"><span>Comprobante de pago * · {money(game.price)}</span><input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" disabled={busy} onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} /></label>}
          </>}
          <ErrorBox error={error} />
        </form>
      )}
    </Modal>
  )
}
