import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'

export function useTeamAssignments(editionId) {
  const [snapshot, setSnapshot] = useState({ items: [], error: '', loading: true })
  const requestRef = useRef({ version: 0, active: false })
  const refresh = useCallback(async () => {
    const requests = requestRef.current
    const id = ++requests.version
    if (!editionId) { setSnapshot({ items: [], error: '', loading: false }); return }
    try {
      const { data, error } = await supabase.rpc('list_team_assignments', { p_edition_id: editionId })
      if (error || !Array.isArray(data)) throw new Error('No se pudieron cargar las asignaciones. Comprueba la conexión y la migración 039.')
      if (requests.active && id === requests.version) setSnapshot({ items: data, error: '', loading: false })
    } catch (problem) { if (requests.active && id === requests.version) setSnapshot({ items: [], error: problem.message, loading: false }) }
  }, [editionId])
  useEffect(() => {
    const requests = requestRef.current
    requests.active = true
    void refresh()
    const update = () => { if (!document.hidden) void refresh() }
    const timer = window.setInterval(update, 15000)
    window.addEventListener('focus', update)
    return () => { requests.active = false; requests.version++; window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [refresh])
  return { ...snapshot, refresh }
}
