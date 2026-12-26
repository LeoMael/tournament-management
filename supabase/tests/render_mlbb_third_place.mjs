import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const { default: StagePreview } = await server.ssrLoadModule('/src/features/stages/components/StagePreview.jsx')
  const { default: RoundFormat } = await server.ssrLoadModule('/src/features/stages/components/RoundFormat.jsx')
  const { default: BracketView } = await server.ssrLoadModule('/src/features/stages/components/BracketView.jsx')

  const previewHtml = renderToStaticMarkup(React.createElement(StagePreview, {
    type: 'single_elim',
    total: 8,
    config: { third_place: true },
    roundBo: [1, 3, 3],
    thirdBo: 3,
  }))
  assert.match(previewHtml, /aria-label="Partido por el tercer puesto"/)
  assert.match(previewHtml, /3\.º puesto/)
  assert.match(previewHtml, /Perdedor M5/)
  assert.match(previewHtml, /Perdedor M6/)
  assert.match(previewHtml, /Incluye partido por el 3\.º puesto/)
  assert.match(previewHtml, />M8</)

  const previewWithout = renderToStaticMarkup(React.createElement(StagePreview, {
    type: 'single_elim',
    total: 8,
    config: { third_place: false },
    roundBo: [1, 3, 3],
  }))
  assert.doesNotMatch(previewWithout, /Partido por el tercer puesto/)
  assert.doesNotMatch(previewWithout, /Perdedor M5/)

  const roundFmtHtml = renderToStaticMarkup(React.createElement(RoundFormat, {
    values: [1, 3, 3],
    onChange() {},
    thirdBo: 3,
    onThirdBo() {},
  }))
  assert.match(roundFmtHtml, /Semifinal/)
  assert.match(roundFmtHtml, /Final/)
  assert.match(roundFmtHtml, /3\.º puesto/)

  const bracketHtml = renderToStaticMarkup(React.createElement(BracketView, {
    rounds: [
      { round: 1, name: 'Semifinal', matches: [{ key: 's1', name: 'M1' }, { key: 's2', name: 'M2' }] },
      { round: 2, name: 'Final', matches: [{ key: 'f1', name: 'M3' }] },
    ],
    thirdPlace: { key: 'tp', name: 'M4' },
    renderMatch: (m) => React.createElement('div', { className: 'bm' }, m.name),
    renderThirdPlaceHeaderExtra: () => React.createElement('span', null, 'BO3'),
  }))
  assert.match(bracketHtml, /class="brv-wrap /)
  assert.match(bracketHtml, /class="brv-third"/)
  assert.match(bracketHtml, />M4</)
  // El bloque de 3.º puesto vive fuera de .brv-round para no alterar conectores de la Final.
  assert.ok(bracketHtml.indexOf('Final') < bracketHtml.indexOf('brv-third'))

  console.log('PASS render_mlbb_third_place: StagePreview, RoundFormat y BracketView con 3.º puesto')
} finally {
  await server.close()
}
