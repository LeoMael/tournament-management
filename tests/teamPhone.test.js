import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_PHONE_COUNTRY, PHONE_COUNTRIES, teamWhatsappLabel, teamWhatsappValue, validTeamWhatsapp } from '../src/features/registrations/lib/teamPhone.js'

test('Perú es el país por defecto y se guarda igual que antes (9 dígitos)', () => {
  assert.equal(DEFAULT_PHONE_COUNTRY, 'PE')
  assert.equal(PHONE_COUNTRIES[0].code, 'PE')
  assert.equal(teamWhatsappValue('PE', '987654321'), '987654321')
  assert.equal(teamWhatsappValue('PE', '+51 987 654 321'), '987654321')
  assert.equal(teamWhatsappValue('PE', '98765432'), '')
  assert.equal(teamWhatsappValue('PE', '393331234567'), '')
  assert.equal(teamWhatsappLabel('PE', '987654321'), '987654321')
})

test('la lista no incluye Brasil ni Estados Unidos', () => {
  const codes = PHONE_COUNTRIES.map((country) => country.code)
  assert.ok(!codes.includes('BR'))
  assert.ok(!codes.includes('US'))
})

test('otros países se guardan con su código delante', () => {
  assert.equal(teamWhatsappValue('IT', '333 123 4567'), '393331234567')
  assert.equal(teamWhatsappValue('IT', '+39 333 123 4567'), '393331234567')
  assert.equal(teamWhatsappValue('IT', '0039 3331234567'), '393331234567')
  assert.equal(teamWhatsappValue('IT', '393331234567'), '393331234567')
  assert.equal(teamWhatsappLabel('IT', '3331234567'), '+39 3331234567')
  assert.equal(teamWhatsappValue('BO', '71234567'), '59171234567')
  assert.equal(teamWhatsappValue('CL', '9 1234 5678'), '56912345678')
  assert.equal(teamWhatsappValue('CO', '300 123 4567'), '573001234567')
  assert.equal(teamWhatsappValue('MX', '55 1234 5678'), '525512345678')
  assert.equal(teamWhatsappValue('ES', '612 34 56 78'), '34612345678')
  assert.equal(teamWhatsappValue('UY', '094 123 456'), '59894123456')
})

test('quita el 0 local donde corresponde y agrega el 9 de celular argentino', () => {
  assert.equal(teamWhatsappValue('EC', '0991234567'), '593991234567')
  assert.equal(teamWhatsappValue('VE', '0412-1234567'), '584121234567')
  assert.equal(teamWhatsappValue('PY', '0981 123456'), '595981123456')
  assert.equal(teamWhatsappValue('AR', '11 2345 6789'), '5491123456789')
  assert.equal(teamWhatsappValue('AR', '9 11 2345 6789'), '5491123456789')
  assert.equal(teamWhatsappValue('AR', '+54 9 11 2345 6789'), '5491123456789')
})

test('rechaza números incompletos, con letras o con otro código de país', () => {
  assert.equal(teamWhatsappValue('IT', '33312'), '')
  assert.equal(teamWhatsappValue('IT', '333abc4567'), '')
  assert.equal(teamWhatsappValue('IT', '+34 612345678'), '')
  assert.equal(teamWhatsappValue('CO', '12345678901234'), '')
  assert.equal(validTeamWhatsapp('ES', ''), false)
})

test('otro país pide el número completo con su código', () => {
  assert.equal(teamWhatsappValue('OTHER', '+81 90 1234 5678'), '819012345678')
  assert.equal(teamWhatsappValue('OTHER', '0081 9012345678'), '819012345678')
  assert.equal(teamWhatsappLabel('OTHER', '+81 9012345678'), '+819012345678')
  assert.equal(teamWhatsappValue('OTHER', '+51 987654321'), '')
  assert.equal(teamWhatsappValue('OTHER', '12345'), '')
  assert.equal(teamWhatsappValue('OTHER', '+0 123456789'), '')
})

test('los números guardados nunca se confunden con uno peruano en el panel', () => {
  // El panel agrega +51 a números de 9 dígitos que empiezan con 9: ninguno extranjero queda así.
  for (const country of PHONE_COUNTRIES.filter((c) => c.code !== 'PE' && c.code !== 'OTHER')) {
    const saved = teamWhatsappValue(country.code, country.example)
    assert.ok(saved, `ejemplo inválido para ${country.name}`)
    assert.ok(saved.length >= 10 && saved.length <= 15, country.name)
    assert.ok(saved.startsWith(country.dial), country.name)
  }
})
