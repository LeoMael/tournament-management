import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'
import { readRegistrations, registrationLoader, watchRegistrations } from './registrationRefresh'

export function useRegistrations(paused) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const loader = useRef(null)
  const refresh = useCallback(async () => loader.current?.refresh(), [])
  useEffect(() => {
    const current = registrationLoader({ read: () => readRegistrations(supabase), onData: setRows, onError: setError })
    loader.current = current
    return () => { current.dispose(); loader.current = null }
  }, [])
  useEffect(() => watchRegistrations({ refresh, paused: () => paused }), [refresh, paused])
  return { rows, error, refresh }
}
