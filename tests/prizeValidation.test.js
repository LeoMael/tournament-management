import test from 'node:test'
import assert from 'node:assert/strict'
import { prizeAdditionalReward, prizePoolTotal, prizeRewardText, validPoolAmount, validPrizeReward } from '../src/features/settings/lib/prizeValidation.js'

test('los importes aceptan solo montos válidos', () => {
  for (const value of [null, undefined, '', '-1', '1000001', 'abc', 'Infinity']) assert.equal(validPoolAmount(value), false)
  for (const value of ['0', '100.50', '1000000']) assert.equal(validPoolAmount(value), true)
})

test('la bolsa suma los premios en céntimos sin deducir dinero de texto u objetos', () => {
  const rows = [{ amount: '140', additional: 'Trofeo' }, { amount: 80 }, { amount: 40 }]
  assert.equal(prizePoolTotal(rows), 260)
  assert.equal(prizePoolTotal([{ amount: 0.1 }, { amount: 0.2 }]), 0.3)
  assert.equal(prizePoolTotal([{ amount: 0, additional: 'Vale de S/ 100' }]), 0)
  assert.equal(rows[0].amount, '140')
  for (const rows of [[{ amount: '' }], [{ amount: -1 }], [{ amount: 1.234 }], [{ amount: 1000000 }, { amount: 1 }]]) assert.equal(prizePoolTotal(rows), null)
})
test('un premio anunciado requiere texto y admite premios no monetarios', () => {
  assert.equal(validPrizeReward('', false), true)
  assert.equal(validPrizeReward('  ', true), false)
  assert.equal(validPrizeReward('Teclado gamer', true), true)
  assert.equal(validPrizeReward('S/ 100 + medalla', true), true)
  assert.equal(validPrizeReward('a'.repeat(241), false), false)
})

test('genera el texto con el importe de pagos sin reutilizar dinero antiguo del texto', () => {
  assert.equal(prizeRewardText(140, prizeAdditionalReward('S/ 260.00')), 'S/ 140.00')
  assert.equal(prizeRewardText('80', prizeAdditionalReward('S/ 20.00 + Medalla')), 'S/ 80.00 + Medalla')
  assert.equal(prizeRewardText(40), 'S/ 40.00')
  assert.equal(prizeAdditionalReward('S/ 1,000.50 + Trofeo + medalla'), 'Trofeo + medalla')
})

test('conserva premios no monetarios y no deduce importes de texto libre', () => {
  for (const text of ['Teclado gamer', 'Vale de S/ 100', 'S/ 100 en productos']) {
    assert.equal(prizeAdditionalReward(text), text)
    assert.equal(prizeRewardText(0, prizeAdditionalReward(text)), text)
  }
  assert.equal(prizeRewardText(0, prizeAdditionalReward('S/ 0.00')), '')
  assert.equal(validPrizeReward(prizeRewardText(0), true), false)
  assert.equal(prizeAdditionalReward(null), '')
})
