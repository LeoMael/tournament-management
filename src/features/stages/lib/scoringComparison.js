import { DEFAULT_PLACEMENT_POINTS } from './bracket.js'

const fold = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const ordinal = '(\\d{1,2})\\s*(?:\\.\\s*[º°ª]?|[º°ª]|ro|do|er|to|mo|vo|no)?'
const positionPattern = new RegExp(`^${ordinal}(?:\\s*(?:a|al|hasta|[-–—])\\s*${ordinal})?$`)
const killPattern = /^(?:(?:por(?: cada)?|cada)\s+)?(?:asesinato|eliminacion|kill)s?(?:\s*\((?:kill|asesinato|eliminacion)s?\))?$/

// Referencia de solo lectura. Nunca convierte texto ambiguo en reglas de cálculo.
export function compareScoring(table, config = {}) {
  const values = new Map(), ambiguous = new Set()
  let unreadable = 0
  for (const row of Array.isArray(table) ? table : []) {
    const position = fold(row.pos).replace(/\s*\(booyah!?\)$/, '').trim()
    const points = fold(row.pts).match(/^\+?(\d+(?:[.,]\d+)?)\s*(?:pts?\.?|puntos?)?(?:\s*\/\s*(?:kill|asesinato|eliminacion)s?)?$/)
    const range = position.match(positionPattern)
    const kill = killPattern.test(position)
    if (!points || (!kill && (!range || fold(row.pts).includes('/')))) { unreadable++; continue }
    const from = kill ? 0 : Number(range[1]), to = kill ? 0 : Number(range[2] ?? range[1])
    if (!kill && (from < 1 || to > 12 || to < from)) { unreadable++; continue }
    const amount = Number(points[1].replace(',', '.'))
    if (!Number.isFinite(amount)) { unreadable++; continue }
    for (let place = from; place <= to; place++) {
      const key = kill ? 'kill' : place
      if (values.has(key) && values.get(key) !== amount) ambiguous.add(key)
      values.set(key, amount)
    }
  }
  const differences = [], missing = []
  const rules = config ?? {}
  const placement = rules.placement_points ?? DEFAULT_PLACEMENT_POINTS
  for (const key of [...Array.from({ length: 12 }, (_, i) => i + 1), 'kill']) {
    const raw = key === 'kill' ? rules.kill_points ?? 1 : placement[key - 1] ?? 0
    const phase = Number(raw)
    const label = key === 'kill' ? 'Por kill' : `${key}.º puesto`
    if (!values.has(key) || ambiguous.has(key) || String(raw).trim() === '' || !Number.isFinite(phase) || phase < 0) { missing.push(label); continue }
    if (values.get(key) !== phase) differences.push({ label, bases: values.get(key), phase })
  }
  return { state: differences.length ? 'different' : missing.length || unreadable ? 'unverified' : 'match', differences, missing, unreadable }
}
