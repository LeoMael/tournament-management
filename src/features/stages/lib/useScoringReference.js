import { useEffect, useState } from 'react'
import { supabase } from '../../../shared/lib/supabaseClient'

export function useScoringReference() {
  const [reference, setReference] = useState({ table: null, error: '' })
  useEffect(() => {
    let active = true, version = 0
    const load = async () => {
      const request = ++version
      try {
        const { data, error } = await supabase.from('games').select('scoring_table').eq('key', 'ff').single()
        if (active && request === version) setReference({ table: error ? null : data?.scoring_table, error: error?.message ?? '' })
      } catch { if (active && request === version) setReference({ table: null, error: 'No disponible' }) }
    }
    void load()
    const refresh = () => { if (!document.hidden) void load() }
    window.addEventListener('focus', refresh)
    return () => { active = false; window.removeEventListener('focus', refresh) }
  }, [])
  return reference
}
