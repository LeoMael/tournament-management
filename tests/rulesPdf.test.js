import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { PDFDocument } from 'pdf-lib'
import { officialRules } from '../src/features/content/lib/officialRules.js'
import { buildRulesPdf } from '../src/features/content/lib/rulesPdf.js'

const text = (format) => JSON.stringify(officialRules(format))
const logo = (name) => readFileSync(new URL(`../src/features/content/assets/${name}`, import.meta.url))
const logos = { ragnarok: logo('bases-ragnarok.png'), freeFire: logo('bases-free-fire.png') }

test('el PDF del torneo directo conserva el reglamento y no deja nada de la final', () => {
  for (const rounds of [1, 2, 5, 10]) {
    const rules = officialRules({ mode: 'direct', rounds })
    assert.equal(rules.length, 9)
    const all = text({ mode: 'direct', rounds })
    assert.doesNotMatch(all.replace('del modo clasificatoria oficial', ''), /clasificatoria|Gran Final|finalista|veinticuatro/i)
    assert.match(all, new RegExp(`\\(${rounds}\\) partida`))
    assert.match(all, /doce \(12\) escuadras/)
  }
  assert.match(text({ mode: 'direct', rounds: 2 }), /podrán participar en la siguiente partida/)
  assert.doesNotMatch(text({ mode: 'direct', rounds: 1 }), /siguiente partida|última partida|cada partida y/)
  assert.throws(() => officialRules({ mode: 'direct', rounds: 0 }))
})

test('con clasificatoria el PDF es el reglamento original', () => {
  const all = text({ mode: 'qualifier', rounds: 2 })
  for (const part of ['veinticuatro (24) escuadras', 'Ronda preliminar', 'Inicio de la Gran Final', 'Desempate en la Fase Clasificatoria', 'Desempate en la Gran Final']) assert.ok(all.includes(part), part)
})

test('arma un PDF válido para cada formato', async () => {
  for (const format of [{ mode: 'direct', rounds: 1 }, { mode: 'direct', rounds: 2 }, { mode: 'qualifier', rounds: 2 }]) {
    const pdf = await PDFDocument.load(await buildRulesPdf(format, logos))
    assert.equal(pdf.getPageCount(), format.mode === 'direct' ? 3 : 4)
  }
})
