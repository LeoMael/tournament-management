import { useState } from 'react'
import { rpc } from '../../../shared/lib/tournamentModules'
import { useToast } from '../../../app/context/ToastContext'

export default function RoomCapacityVisibility({ room, kind, editionId, disabled, onChanged }) {
  const [saving, setSaving] = useState(false)
  const toast = useToast()
  // Antes de aplicar 052 no se ofrece una operación todavía inexistente.
  if (typeof room.show_capacity !== 'boolean') return null
  const change = async (value) => {
    if (saving || disabled) return
    setSaving(true)
    try {
      const result = await rpc('set_ff_room_capacity_visibility', {
        p_edition_id: editionId, p_kind: kind, p_room_id: room.id, p_show_capacity: value,
      })
      onChanged(result.show_capacity)
      toast.success(result.show_capacity ? 'Cupos visibles en la web.' : 'Cantidades y barra de cupos ocultas en la web.')
    } catch (error) {
      toast.error(error.message)
    } finally { setSaving(false) }
  }
  return <label className="check" style={{ margin: '.75rem 0' }}>
    <input type="checkbox" role="switch" checked={room.show_capacity} disabled={saving || disabled} onChange={(event) => change(event.target.checked)} />
    Mostrar cupos <small className="hint">(web pública)</small>
  </label>
}
