import EditionSettings from '../../components/EditionSettings'
import PrizeSettings from './components/PrizeSettings'
import MigrationHistory from './components/MigrationHistory'
import { migrationStatus } from './lib/migrations'
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../shared/lib/supabaseClient'
import { useToast } from '../../app/context/ToastContext'
import { ErrorBox, PageHeader, Spinner } from '../../shared/components/ui'
import { money, toLocalInput } from '../../shared/lib/format'
import { gameDeadline, registrationState } from '../registrations/lib/registrationState'
import { publicUrl, removeFile, uploadFile } from '../../shared/lib/storage'

function GeneralCard({ initial, onSaved }) {
  const toast = useToast()
  const [form, setForm] = useState({
    yape_number: initial.yape_number,
    yape_holder: initial.yape_holder,
    contact_whatsapp: initial.contact_whatsapp,
    whatsapp_group_url: initial.whatsapp_group_url ?? '',
  })
  const [qrFile, setQrFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const save = async (e) => {
    e.preventDefault()
    const group = form.whatsapp_group_url.trim()
    if (group && !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,60}$/.test(group)) {
      return toast.error('El enlace del grupo debe ser de la forma https://chat.whatsapp.com/…')
    }
    setBusy(true)
    try {
      let qrPath = initial.yape_qr_path
      if (qrFile) qrPath = await uploadFile('public-assets', qrFile)
      const { error } = await supabase.from('tournament_settings').update({
        yape_number: form.yape_number.trim(),
        yape_holder: form.yape_holder.trim(),
        contact_whatsapp: form.contact_whatsapp.replace(/\D/g, ''),
        whatsapp_group_url: group || null,
        yape_qr_path: qrPath,
        updated_at: new Date().toISOString(),
      }).eq('id', 1).eq('updated_at', initial.updated_at).select('id').single()
      if (error) throw new Error(error.message)
      if (qrFile && initial.yape_qr_path) await removeFile('public-assets', initial.yape_qr_path)
      setQrFile(null)
      toast.success('Configuración general guardada.')
      onSaved()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const qr = publicUrl('public-assets', initial.yape_qr_path)
  return (
    <form className="card" onSubmit={save}>
      <h2>Contacto y pago</h2>
      <div className="form-row">
        <label className="field"><span>WhatsApp de contacto</span>
          <input value={form.contact_whatsapp} maxLength={15} inputMode="tel" onChange={(e) => set('contact_whatsapp', e.target.value)} />
        </label>
      </div>
      <div className="form-row">
        <label className="field"><span>Enlace del grupo de WhatsApp (comunidad)</span>
          <input type="url" placeholder="https://chat.whatsapp.com/…" maxLength={120} value={form.whatsapp_group_url} onChange={(e) => set('whatsapp_group_url', e.target.value)} />
        </label>
      </div>
      <div className="form-row">
        <label className="field"><span>Número Yape</span>
          <input value={form.yape_number} maxLength={20} onChange={(e) => set('yape_number', e.target.value)} />
        </label>
        <label className="field"><span>Titular de la cuenta</span>
          <input value={form.yape_holder} maxLength={80} onChange={(e) => set('yape_holder', e.target.value)} />
        </label>
      </div>
      <div className="form-row">
        <label className="field"><span>QR de Yape (PNG / JPG / WEBP)</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setQrFile(e.target.files?.[0] ?? null)} />
        </label>
        {qr && <img src={qr} alt="QR Yape actual" className="receipt" style={{ maxHeight: 140 }} />}
      </div>
      <button className="btn btn--primary" disabled={busy} type="submit">{busy ? 'Guardando…' : 'Guardar'}</button>
    </form>
  )
}

function GameCard({ game, settings, onSaved }) {
  const toast = useToast()
  // Sin la migración 056 el juego aún no tiene fecha propia: se muestra la común, sin editarla.
  const ownDeadline = game.registration_deadline !== undefined
  const savedDeadline = toLocalInput(gameDeadline(game, settings))
  const [now] = useState(() => Date.now())
  const state = registrationState(game, settings, now)
  const [form, setForm] = useState({
    price: String(game.price), max_teams: String(game.max_teams),
    starters: String(game.starters), substitutes: String(game.substitutes),
    deadline: savedDeadline,
  })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const save = async (e) => {
    e.preventDefault()
    const price = Number(form.price)
    const max = Number(form.max_teams)
    const starters = Number(form.starters)
    const subs = Number(form.substitutes)
    if (ownDeadline && !form.deadline) return toast.error('Define hasta cuándo se reciben inscripciones.')
    if (!(price >= 0 && price <= 10000)) return toast.error('Precio inválido.')
    if (!Number.isInteger(max) || max < 1) return toast.error('Cupo inválido.')
    if (!Number.isInteger(starters) || starters < 1 || !Number.isInteger(subs) || subs < 0) return toast.error('Roster inválido.')
    if (price !== Number(game.price) && !window.confirm(`¿Cambiar la tarifa de ${game.name} de ${money(game.price)} a ${money(price)}? Las inscripciones ya recibidas conservan su monto.`)) return
    setBusy(true)
    try {
      const { error } = await supabase.from('games').update({
        price, max_teams: max, starters, substitutes: subs,
        ...(ownDeadline && form.deadline !== savedDeadline ? { registration_deadline: new Date(form.deadline).toISOString() } : {}),
        // Con una fecha que aún no llega, el juego queda abierto; al pasar, se cierra solo.
        ...(ownDeadline && new Date(form.deadline).getTime() > Date.now() ? { is_open: true } : {}),
        updated_at: new Date().toISOString(),
      }).eq('key', game.key)
      if (error) throw new Error(error.message)
      toast.success(`${game.name} actualizado.`)
      onSaved()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <h2><span className={`tag tag--${game.key}`}>{game.key.toUpperCase()}</span> {game.name}</h2>
      <p>Inscripciones: <span className={`badge badge--${state.open ? 'approved' : 'rejected'}`}>{state.text}</span></p>
      <label className="field"><span>Cierran el (hora local)</span>
        <input type="datetime-local" required={ownDeadline} disabled={!ownDeadline} value={form.deadline} onChange={(e) => set('deadline', e.target.value)} />
      </label>
      <p className="hint">{!ownDeadline
        ? 'Para cambiar esta fecha falta aplicar la migración 056 en Supabase.'
        : form.deadline !== savedDeadline
          ? 'Falta guardar la nueva fecha.'
          : state.open
            ? 'Se cierran solas en esa fecha. Para cerrar antes, pon una fecha que ya pasó y guarda.'
            : 'Para abrirlas, pon una fecha que aún no llega y guarda.'}</p>
      <div className="form-row">
        <label className="field"><span>Precio por equipo (S/)</span>
          <input type="number" min="0" max="10000" step="0.5" value={form.price} onChange={(e) => set('price', e.target.value)} />
        </label>
        <label className="field"><span>Cupo máximo de equipos</span>
          <input type="number" min="1" max="1000" value={form.max_teams} onChange={(e) => set('max_teams', e.target.value)} />
        </label>
      </div>
      <div className="form-row">
        <label className="field"><span>Titulares</span>
          <input type="number" min="1" max="10" value={form.starters} onChange={(e) => set('starters', e.target.value)} />
        </label>
        <label className="field"><span>Suplentes</span>
          <input type="number" min="0" max="5" value={form.substitutes} onChange={(e) => set('substitutes', e.target.value)} />
        </label>
      </div>
      <p className="hint" style={{ marginBottom: 16 }}>El reglamento en PDF y sus textos se editan en “Contenido del sitio”.</p>
      <button className="btn btn--primary" disabled={busy} type="submit">{busy ? 'Guardando…' : 'Guardar'}</button>
    </form>
  )
}

export default function Settings() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [version, setVersion] = useState(0)
  const [migration, setMigration] = useState({ state: 'loading', hasPrizes: false, rows: [] })
  const [migrationLoading, setMigrationLoading] = useState(false)
  const refreshMigration = useCallback(async () => {
    setMigrationLoading(true)
    try {
      const { data: rows, error: err } = await supabase.from('schema_migrations').select('version, description, applied_at')
      const status = migrationStatus(rows, err)
      setMigration(status)
      return status
    } catch (err) {
      setMigration(migrationStatus(null, err))
    } finally {
      setMigrationLoading(false)
    }
  }, [])
  useEffect(() => { refreshMigration() }, [refreshMigration])

  useEffect(() => {
    let active = true
    ;(async () => {
      const [s, g, p, pools] = await Promise.all([
        supabase.from('tournament_settings').select('*').eq('id', 1).single(),
        supabase.from('games').select('*').order('key'),
        supabase.from('prizes').select('id, game_key, place, label, amount, reward_text, description, is_announced').order('place'),
        supabase.from('game_prize_pools').select('game_key, amount, is_announced, updated_at'),
      ])
      if (!active) return
      const err = s.error || g.error
      if (err) setError(err.message)
      else setData({ version, settings: s.data, games: g.data, prizes: p.data, prizesError: p.error, pools: pools.data, poolsError: pools.error })
    })()
    return () => { active = false }
  }, [version])

  const refreshVersionAndPrizes = async () => {
    const status = await refreshMigration()
    if (status?.rows.some((row) => row.version === '006') && (data?.prizesError || data?.poolsError)) {
      try {
        const [prizesResult, poolsResult] = await Promise.all([
          supabase.from('prizes').select('id, game_key, place, label, amount, reward_text, description, is_announced').order('place'),
          supabase.from('game_prize_pools').select('game_key, amount, is_announced, updated_at'),
        ])
        setData((current) => ({ ...current,
          ...(current?.prizesError ? { prizes: prizesResult.data, prizesError: prizesResult.error } : {}),
          ...(current?.poolsError ? { pools: poolsResult.data, poolsError: poolsResult.error } : {}),
        }))
      } catch (err) {
        setData((current) => ({ ...current, ...(current?.prizesError ? { prizesError: err } : {}), ...(current?.poolsError ? { poolsError: err } : {}) }))
      }
    }
  }
  const reload = () => setVersion((v) => v + 1)
  if (error) return <ErrorBox error={error} />
  if (!data) return <Spinner />

  // `key` reinicia los formularios tras guardar, cuando ya llegaron los datos nuevos.
  return (
    <>
      <PageHeader eyebrow="Sistema" title="Configuración" subtitle="Precios, premios, cupos, fechas de inscripción y datos de pago. Los cambios se reflejan en el sitio público." />
      <div className="grid" style={{ gap: '1rem' }}>
        <GeneralCard key={`g-${data.version}`} initial={data.settings} onSaved={reload} />
        <div className="grid grid--2">
          {data.games.map((g) => <GameCard key={`${g.key}-${data.version}`} game={g} settings={data.settings} onSaved={reload} />)}
        </div>
        {!migration.rows.some((row) => row.version === '006') ? (
          <div className="card"><h2>Bolsa y premios</h2><p>La migración 006 debe estar registrada para editar la bolsa total y los premios. Consulta el historial de versiones.</p></div>
        ) : data.prizesError || data.poolsError ? (
          <div className="card"><h2>Bolsa y premios</h2><p>No se pudieron cargar los datos de premios. Verifica la migración 006 y actualiza la versión; no se guardaron cambios de premios.</p></div>
        ) : <PrizeSettings key={`prizes-${version}-${migration.rows.some((row) => row.version === '050')}`} games={data.games} prizes={data.prizes} pools={data.pools} editionId={data.settings.edition_id} automaticPool={migration.rows.some((row) => row.version === '050')} />}
        {data.prizes?.some((p) => p.game_key === null) && <details className="card"><summary>Premios anteriores · {data.prizes.filter((p) => p.game_key === null).length} sin asignar</summary><p>Estos valores se conservan sin asignar. Ingresa manualmente los premios correspondientes en cada juego.</p>{data.prizes.filter((p) => p.game_key === null).map((p) => <p key={p.id}>Puesto {p.place} · {p.label} · {money(p.amount)}{p.description ? ` · ${p.description}` : ''}</p>)}</details>}
        <EditionSettings />
        <MigrationHistory status={migration} loading={migrationLoading} onRefresh={refreshVersionAndPrizes} />
      </div>
    </>
  )
}
