import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useToast } from '../context/ToastContext'
import { Modal, ErrorBox } from './ui'
import { prepareWhatsAppLaunch } from '../lib/whatsappLaunch'
import { mlbbAccessLink } from '../lib/mlbbAccessWhatsApp'

export default function MlbbMatchAccess({ stage, match, onClose }) {
  const toast = useToast()
  const [payload, setPayload] = useState(null), [error, setError] = useState('')
  const [gameId, setGameId] = useState(''), [password, setPassword] = useState(''), [visible, setVisible] = useState(false)
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false)
  const stateRef = useRef({ active: false, busy: false, dirty: false, base: null, baseHash: null, version: 0 })
  const [target, setTarget] = useState(() => {
    try { return window.localStorage.getItem('ragnarok:team-whatsapp-target') === 'app' ? 'app' : 'web' } catch { return 'web' }
  })
  const validate = useCallback((data) => {
    if (data?.match?.id !== match.id || data.match.stage_id !== stage.id || data.match.edition_id !== stage.edition_id || !Array.isArray(data.teams) || data.teams.length !== 2 || !data.context_hash) throw new Error('El enfrentamiento cambió. Cierra y vuelve a abrir su acceso.')
    return data
  }, [match.id, stage.id, stage.edition_id])
  const apply = (data) => {
    const state = stateRef.current
    setPayload(data)
    if (!state.dirty) { setGameId(data.access?.game_room_id ?? ''); setPassword(data.access?.room_password ?? ''); state.base = data.access?.revision ?? null }
  }
  const load = useCallback(async (discard = false) => {
    const state = stateRef.current
    if (state.busy) return
    const version = ++state.version
    if (discard) { state.dirty = false; setDirty(false); setLoading(true) }
    try {
      const { data, error: problem } = await supabase.rpc('get_mlbb_match_access', { p_edition_id: stage.edition_id, p_match_id: match.id })
      if (problem) throw new Error(problem.message)
      if (!state.active || version !== state.version) return
      validate(data); setPayload(data); setError('')
      if (!state.dirty) { setGameId(data.access?.game_room_id ?? ''); setPassword(data.access?.room_password ?? ''); state.base = data.access?.revision ?? null }
    } catch (problem) { if (state.active && version === state.version) { setPayload(null); setError(problem.message || 'Comprueba la conexión y aplica la migración 040.') } }
    finally { if (state.active && version === state.version) setLoading(false) }
  }, [match.id, stage.edition_id, validate])
  useEffect(() => {
    const state = stateRef.current
    state.active = true; void load()
    const refresh = () => { if (!document.hidden) void load() }
    const timer = window.setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => { state.active = false; state.version++; window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [load])
  const change = (setter, value) => {
    const state = stateRef.current
    if (!state.dirty) { state.base = payload?.access?.revision ?? null; state.baseHash = payload?.context_hash ?? null }
    state.dirty = true; setDirty(true); setter(value)
  }
  const save = async (event) => {
    event.preventDefault()
    const state = stateRef.current
    if (state.busy || !payload || loading || !dirty) return
    state.busy = true; state.version++; setBusy(true); setError('')
    try {
      const { data, error: problem } = await supabase.rpc('save_mlbb_match_access', {
        p_edition_id: stage.edition_id, p_match_id: match.id, p_game_room_id: gameId.trim(), p_room_password: password.trim(), p_expected_revision: state.base, p_expected_hash: state.baseHash,
      })
      if (problem) throw new Error(problem.message)
      validate(data); state.dirty = false; setDirty(false); apply(data); toast.success('Acceso guardado para este enfrentamiento.')
    } catch (problem) { setError(problem.message) }
    finally { state.busy = false; setBusy(false) }
  }
  const send = async (teamId) => {
    const state = stateRef.current
    if (state.busy || state.dirty || !payload || error || !mlbbAccessLink(payload, teamId)) return
    let launch
    try {
      launch = prepareWhatsAppLaunch(target)
      state.busy = true; state.version++; setBusy(true)
      const { data, error: problem } = await supabase.rpc('count_mlbb_access_click', {
        p_edition_id: stage.edition_id, p_match_id: match.id, p_registration_id: teamId,
        p_expected_revision: payload.access.revision, p_expected_hash: payload.context_hash,
      })
      if (problem) throw new Error(problem.message)
      validate(data)
      if (data.context_hash !== payload.context_hash || data.access?.revision !== payload.access.revision) throw new Error('El acceso cambió. Recarga antes de enviar.')
      const href = mlbbAccessLink(data, teamId)
      if (!href) throw new Error('Revisa el WhatsApp del capitán y los equipos del enfrentamiento.')
      apply(data); launch.open(href)
    } catch (problem) { launch?.close(); setError(problem.message) }
    finally { state.busy = false; setBusy(false) }
  }
  const chooseTarget = (value) => {
    setTarget(value)
    try { window.localStorage.setItem('ragnarok:team-whatsapp-target', value) } catch { /* Conserva la elección en memoria. */ }
  }
  return <Modal title="Acceso de sala · MLBB" onClose={onClose} wide>
    <MlbbAccessControls payload={payload} gameId={gameId} password={password} visible={visible} target={target} loading={loading} busy={busy} dirty={dirty} error={error}
      onGameId={(value) => change(setGameId, value)} onPassword={(value) => change(setPassword, value)} onVisible={() => setVisible(!visible)} onTarget={chooseTarget} onSave={save} onSend={send} onReload={() => load(true)} />
  </Modal>
}

export function MlbbAccessControls({ payload, gameId, password, visible, target, loading, busy, dirty, error, onGameId, onPassword, onVisible, onTarget, onSave, onSend, onReload }) {
  return <>
    {payload && <h3>{payload.teams.map((t) => t.team_name).join(' vs ')}</h3>}
    <ErrorBox error={error} />
    {loading && <p className="hint">Cargando acceso y capitanes…</p>}
    <form onSubmit={onSave}>
      <div className="form-row">
        <label className="field"><span>ID de la sala</span><input maxLength={100} required autoComplete="off" disabled={busy || loading || !payload} value={gameId} onChange={(e) => onGameId(e.target.value)} /></label>
        <label className="field"><span>Contraseña</span><div className="row-actions"><input maxLength={100} required autoComplete="off" type={visible ? 'text' : 'password'} disabled={busy || loading || !payload} value={password} onChange={(e) => onPassword(e.target.value)} /><button type="button" className="btn btn--sm" onClick={onVisible}>{visible ? 'Ocultar' : 'Mostrar'}</button></div></label>
      </div>
      <div className="row-actions"><button type="submit" className="btn btn--primary" disabled={busy || loading || !payload || !dirty || !gameId.trim() || !password.trim()}>Guardar acceso</button><button type="button" className="btn" disabled={busy} onClick={onReload}>Recargar / descartar cambios</button></div>
    </form>
    {payload?.access && !payload.access.for_current_teams && <p className="hint">El emparejamiento cambió. Guarda un nuevo acceso para estos equipos antes de enviarlo.</p>}
    {dirty && <p className="hint">Guarda los cambios antes de enviar el acceso.</p>}
    <div className="filter-bar" style={{ marginTop: 16 }}><span className="hint">Abrir WhatsApp en:</span><div className="seg" role="group" aria-label="Dónde abrir el acceso MLBB">{[['app', 'Aplicación instalada'], ['web', 'Navegador']].map(([value, label]) => <button type="button" className={`seg-btn ${target === value ? 'seg-btn--on' : ''}`} key={value} aria-pressed={target === value} disabled={busy} onClick={() => onTarget(value)}>{label}</button>)}</div></div>
    <div className="table-wrap"><table><thead><tr><th>Equipo</th><th>Capitán / contacto</th><th>Acceso</th></tr></thead><tbody>{(payload?.teams ?? []).map((team) => <tr key={team.id}>
      <td>{team.team_name}</td><td>{team.captain_name}<small className="tm-cell-note">{team.whatsapp}</small></td>
      <td><div className="row-actions"><button type="button" className="btn btn--sm btn--ok" disabled={busy || loading || dirty || !!error || !mlbbAccessLink(payload, team.id)} onClick={() => onSend(team.id)}>Enviar a capitán</button><span className="hint" title="Clics de acceso para este equipo y los datos actuales">{payload.counts?.[team.id] ?? 0}</span></div></td>
    </tr>)}</tbody></table></div>
    <p className="hint">Solo se prepara el mensaje para los dos equipos de este cruce. Tú pulsas Enviar en WhatsApp. Los números cuentan clics y son independientes de confirmación y bloque. Al cambiar el acceso o los datos del aviso, se muestra un contador nuevo.</p>
  </>
}
