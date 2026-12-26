import { useEffect, useState } from 'react'
import { supabase } from '../shared/lib/supabaseClient'
import ScoringComparison from '../features/stages/components/ScoringComparison'

export default function ScoringStageChecks({ table }) {
  const [snapshot, setSnapshot] = useState({ stages: null, error: '' })
  useEffect(() => {
    let active = true, version = 0
    const load = async () => {
      const request = ++version
      try {
        const { data, error } = await supabase.from('stages').select('id,name,config').eq('game_key', 'ff').eq('type', 'battle_royale').order('position')
        if (active && request === version) setSnapshot({ stages: error ? null : data, error: error?.message ?? '' })
      } catch { if (active && request === version) setSnapshot({ stages: null, error: 'No disponible' }) }
    }
    void load()
    const refresh = () => { if (!document.hidden) void load() }
    window.addEventListener('focus', refresh)
    return () => { active = false; window.removeEventListener('focus', refresh) }
  }, [])
  return <details className="scoring-stage-checks"><summary>Comparar con las fases de Free Fire</summary>
    <p className="hint">Compara el texto de este editor, incluso antes de guardarlo, con las fases visibles para tu usuario.</p>
    {snapshot.error ? <p className="hint">No se pudieron consultar las fases. Puedes conservar o editar la tabla informativa.</p> : snapshot.stages === null ? <p className="hint">Consultando fases…</p> : !snapshot.stages.length ? <p className="hint">Todavía no hay fases de Free Fire disponibles para comparar.</p> : snapshot.stages.map((stage) => <ScoringComparison key={stage.id} table={table} config={stage.config} title={stage.name} />)}
  </details>
}
