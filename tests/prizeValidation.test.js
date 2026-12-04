import test from 'node:test'
import assert from 'node:assert/strict'
import { prizeAdditionalReward, prizeRewardText, validPoolAmount, validPrizeReward } from '../src/lib/prizeValidation.js'

test('una bolsa independiente acepta solo montos válidos', () => {
  for (const value of [null, undefined, '', '-1', '1000001', 'abc', 'Infinity']) assert.equal(validPoolAmount(value), false)
  for (const value of ['0', '100.50', '1000000']) assert.equal(validPoolAmount(value), true)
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
