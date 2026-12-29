import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { lightLogoUrl } from '../src/shared/lib/lightLogo.js'

test('el logo liviano sale de la web pública y conserva la dirección del original', () => {
  const logo = 'https://proyecto.supabase.co/storage/v1/object/public/team-logos/a b.png'
  const url = new URL(lightLogoUrl(logo))
  assert.equal(url.origin, 'https://ragnarokseries.games')
  assert.equal(url.searchParams.get('url'), logo)
  assert.equal(lightLogoUrl(null), null)
})

test('la política de seguridad del panel permite esa imagen', () => {
  const imagenes = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8').match(/"img-src [^"]+"/)[0]
  assert.ok(imagenes.includes('https://ragnarokseries.games'))
})
