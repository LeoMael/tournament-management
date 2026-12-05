import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { money, dateTime, GAME_LABEL } from '../lib/format'
import { ErrorBox, PageHeader, Spinner, StatusBadge } from '../components/ui'
import { loadEditionBalance } from '../lib/editionBalance'
import '../components/EditionBalance.css'

export default function Dashboard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true
    ;(async () => {
      const settings = await supabase.from('tournament_settings').select('edition_id').eq('id', 1).single()
      const [games, regs, finance] = await Promise.all([
        supabase.from('games').select('*').order('key'),
        supabase.from('registrations').select('id, game_key, team_name, status, amount_due, created_at, registration_origin').order('created_at', { ascending: false }),
        supabase.rpc('current_edition_finances'),
      ])
      let balance, balanceError = ''
      try {
        if (settings.error) throw new Error('No se pudo identificar la edición.')
        balance = await loadEditionBalance(supabase, settings.data?.edition_id)
        const check = await supabase.from('tournament_settings').select('edition_id').eq('id', 1).single()
        if (check.error || check.data?.edition_id !== settings.data.edition_id) throw new Error('La edición cambió. Actualiza la página.')
      } catch (problem) { balance = null; balanceError = problem.message }
      if (!active) return
      const err = games.error || regs.error
      if (err) setError(err.message)
      else setData({ games: games.data, regs: regs.data, finance: finance.error ? null : finance.data, balance, balanceError })
    })()
    return () => { active = false }
  }, [])

  if (error) return <ErrorBox error={error} />
  if (!data) return <Spinner />

  const { games, regs, finance, balance, balanceError } = data
  const sum = (list) => list.reduce((acc, r) => acc + Number(r.amount_due), 0)
  const approved = regs.filter((r) => r.status === 'approved')
  const pending = regs.filter((r) => r.status === 'pending')

  return (
    <>
      <PageHeader eyebrow="Operación" title="Resumen" subtitle="Recaudación registrada, inscripciones de equipos y balance de Free Fire escuadras." />
      <div className="grid grid--4" style={{ marginBottom: '1rem' }}>
        <div className="stat stat--ok"><small>Recaudación confirmada</small><strong>{money(finance ? ['teams', 'individuals', 'solo'].reduce((n, key) => n + Number(finance[key].confirmed), 0) : sum(approved))}</strong><em>{finance ? 'Equipos FF/MLBB + individuales + Solo por kills' : `${approved.length} equipos FF/MLBB aprobados`}</em></div>
        <div className="stat stat--warn"><small>Importe por verificar</small><strong>{money(finance ? ['teams', 'individuals', 'solo'].reduce((n, key) => n + Number(finance[key].pending), 0) : sum(pending))}</strong><em>{finance ? 'Pendientes: equipos FF/MLBB, individuales y Solo por kills' : `${pending.length} equipos FF/MLBB pendientes`}</em></div>
        <div className="stat stat--accent"><small>Inscripciones de equipos</small><strong>{regs.length}</strong><em>FF y MLBB · {regs.filter((r) => r.status === 'rejected').length} rechazadas</em></div>
      </div>

      <section className="card edition-balance"><h2>Balance del torneo · Free Fire escuadras</h2>{balance ? <><div className="edition-balance__metrics"><div><span>Recaudado en Free Fire</span><strong>{money(balance.collected)}</strong></div><div><span>Premios FF pagados</span><strong>{money(balance.paid)}</strong></div><div><span>Saldo después de premios</span><strong style={{ color: balance.balance < 0 ? 'var(--bad)' : undefined }}>{money(balance.balance)}</strong></div></div><p className="hint">Solo el torneo de Free Fire por escuadras. Sin MLBB ni salas Solo/Dúo. Sin descontar otros gastos.</p></> : <ErrorBox error={balanceError || 'Balance no disponible.'} />}</section>
      <div className="grid grid--2" style={{ marginBottom: '1rem' }}>
        {games.map((g) => {
          const mine = regs.filter((r) => r.game_key === g.key)
          const used = mine.filter((r) => r.status === 'pending' || r.status === 'approved').length
          return (
            <div key={g.key} className="card game-card">
              <div className="game-card-head">
                <h2><span className={`tag tag--${g.key}`}>{GAME_LABEL[g.key]}</span> {g.name}</h2>
                <span>{money(g.price)} por equipo {!g.is_open && <span className="badge badge--rejected">Cerrado</span>}</span>
              </div>
              <div><span className="big-fig">{used}</span> <span className="hint" style={{ display: 'inline' }}>de {g.max_teams} cupos ocupados, quedan {g.max_teams - used}</span></div>
              <div className="bar" role="img" aria-label={`${used} de ${g.max_teams} cupos`}><i style={{ width: `${Math.min(100, (used / g.max_teams) * 100)}%` }} /></div>
              <p className="hint">
                Aprobados {mine.filter((r) => r.status === 'approved').length} · Pendientes {mine.filter((r) => r.status === 'pending').length} · Rechazados {mine.filter((r) => r.status === 'rejected').length} · Retirados {mine.filter((r) => r.status === 'withdrawn').length}
              </p>
            </div>
          )
        })}
      </div>

      <div className="card">
        <h2>Últimas inscripciones de equipos</h2>
        {regs.length === 0 ? <p className="empty">Aún no hay inscripciones de equipos.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Equipo</th><th>Juego</th><th>Estado</th><th className="num">Monto</th><th>Fecha</th></tr></thead>
              <tbody>
                {regs.slice(0, 8).map((r) => (
                  <tr key={r.id}>
                    <td>{r.team_name}</td>
                    <td><span className={`tag tag--${r.game_key}`}>{GAME_LABEL[r.game_key]}</span></td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="num">{money(r.amount_due)}</td>
                    <td>{dateTime(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
