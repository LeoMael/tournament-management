import { useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'
import { useToast } from '../../../app/context/ToastContext'
import { prizeAdditionalReward, prizePoolTotal, prizeRewardText, validPoolAmount, validPrizeReward } from '../lib/prizeValidation'
import { money } from '../../../shared/lib/format'

const labels = ['CAMPEÓN', 'SUBCAMPEÓN', 'TERCER LUGAR']

export default function PrizesCard({ game, prizes, automaticPool = false, pool, editionId }) {
  const toast = useToast()
  const [rows, setRows] = useState(() => labels.map((label, i) => {
    const prize = prizes.find((p) => p.place === i + 1)
    return { place: i + 1, label: prize?.label ?? label, amount: prize?.amount ?? 0, additional: prizeAdditionalReward(prize?.reward_text), description: prize?.description ?? '', is_announced: prize?.is_announced ?? false }
  }))
  const [busy, setBusy] = useState(false)
  const [publishPool, setPublishPool] = useState(pool?.is_announced ?? false)
  const [savedTotal, setSavedTotal] = useState(pool?.amount ?? 0)
  const total = prizePoolTotal([...rows, ...prizes.filter((prize) => prize.place > 3)])
  const setRow = (place, key, value) => setRows((current) => current.map((row) => row.place === place ? { ...row, [key]: value } : row))

  const save = async (event) => {
    event.preventDefault()
    if (rows.some((row) => !row.label.trim() || !validPrizeReward(prizeRewardText(row.amount, row.additional), row.is_announced) || !validPoolAmount(row.amount))) {
      toast.error('Revisa las etiquetas, los importes y el premio de cada puesto publicado.')
      return
    }
    if (automaticPool && total === null) return toast.error('Revisa los importes: usa hasta dos decimales y una bolsa máxima de S/ 1,000,000.')
    setBusy(true)
    try {
      if (automaticPool) {
        const { data, error } = await supabase.rpc('save_game_prizes', {
          p_edition_id: editionId, p_game_key: game.key, p_publish_pool: publishPool,
          p_prizes: rows.map((row) => ({ place: row.place, label: row.label.trim(), amount: Number(row.amount), additional: row.additional.trim(), description: row.description.trim(), is_announced: row.is_announced })),
        })
        if (error) throw error
        if (data?.game_key !== game.key || Number(data.total) !== total) throw new Error('No se pudo verificar la bolsa guardada. Actualiza la configuración.')
        setSavedTotal(data.total)
      } else {
        const payload = rows.map((row) => ({ game_key: game.key, place: row.place, label: row.label.trim(), amount: Number(row.amount), reward_text: prizeRewardText(row.amount, row.additional), description: row.description.trim(), is_announced: row.is_announced, updated_at: new Date().toISOString() }))
        const { data, error } = await supabase.from('prizes').upsert(payload, { onConflict: 'game_key,place' }).select('game_key,place')
        if (error) throw error
        if (data?.length !== payload.length || payload.some((row) => !data.some((saved) => saved.game_key === row.game_key && saved.place === row.place))) throw new Error('No se pudo verificar que se guardaran todos los premios.')
      }
      toast.success(automaticPool ? `Premios y bolsa de ${game.name} guardados.` : `Premios de ${game.name} guardados.`)
    } catch (error) { toast.error(error.message) } finally { setBusy(false) }
  }

  return (
    <form className="prize-config__prizes" onSubmit={save}>
      <h3>Premios por puesto</h3>
      <p className="hint">Ingresa el dinero una sola vez: se usa para pagos y para generar el texto de la web. Los premios ya confirmados conservan sus importes.</p>
      {automaticPool && <div className="prize-config__automatic-pool">
        <div><span>Bolsa total · automática</span><output aria-label={`Bolsa total de ${game.name}`} aria-live="polite">{total === null ? 'Revisa los importes' : money(total)}</output></div>
        <label className="prize-config__toggle"><input type="checkbox" disabled={busy} checked={publishPool} onChange={(e) => setPublishPool(e.target.checked)} />Publicar bolsa en la web</label>
        <p className="hint">Suma de los premios en dinero. Se actualiza al guardar.{total !== null && Number(savedTotal) !== total && ` Bolsa guardada actualmente: ${money(savedTotal)}.`}</p>
      </div>}
      {rows.map((row) => (
        <div className="prize-config__place" key={row.place}>
          <div className="prize-config__row">
            <strong>{row.place}. {row.label}</strong>
            <label className="field"><span>Premio en dinero (S/)</span><input aria-label={`Premio en dinero del puesto ${row.place}`} type="number" min="0" max="1000000" step="0.01" required disabled={busy} value={row.amount} onChange={(e) => setRow(row.place, 'amount', e.target.value)} /></label>
            <label className="prize-config__toggle"><input type="checkbox" disabled={busy} checked={row.is_announced} onChange={(e) => setRow(row.place, 'is_announced', e.target.checked)} /> {row.is_announced ? 'Publicado' : 'Por anunciar'}</label>
          </div>
          <details>
            <summary>Detalles</summary>
            <div className="form-row">
              <label className="field"><span>Premio adicional (opcional)</span><input maxLength={240} placeholder="Ej. medalla o teclado gamer" disabled={busy} value={row.additional} onChange={(e) => setRow(row.place, 'additional', e.target.value)} /><small>Solo objetos u otros premios; el dinero se ingresa arriba.</small></label>
              <label className="field"><span>Etiqueta</span><input maxLength={40} disabled={busy} value={row.label} onChange={(e) => setRow(row.place, 'label', e.target.value)} /></label>
              <label className="field"><span>Descripción</span><input maxLength={120} disabled={busy} value={row.description} onChange={(e) => setRow(row.place, 'description', e.target.value)} /></label>
            </div>
          </details>
          <p className="hint">Texto para la web: <strong>{prizeRewardText(row.amount, row.additional) || 'Sin premio configurado'}</strong>{!row.is_announced && ' · Por anunciar'}</p>
        </div>
      ))}
      <button className="btn btn--primary" disabled={busy} type="submit">{busy ? 'Guardando…' : 'Guardar premios'}</button>
    </form>
  )
}
