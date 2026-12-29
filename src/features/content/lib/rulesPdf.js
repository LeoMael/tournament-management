// Arma el PDF del reglamento de Free Fire con el diseño oficial (A4, logos, marca de agua, encabezado y pie).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { officialRules, POSITION_POINTS } from './officialRules.js'
import { DIGITS, LIGHTNING, SHIELD, TOURNAMENT } from './lightningArt.js'

const hex = (value) => rgb(...[0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255))
const PURPLE = hex('6D28D9'), DARK = hex('0F172A'), GRAY = hex('808080'), BORDER = hex('CBD5E1'), STRIPE = hex('F4F6FA'), TINT = hex('F0E9FB'), BLACK = rgb(0, 0, 0), WHITE = rgb(1, 1, 1)
const BAND = hex('1C1033'), AMBER = hex('FFB21A'), LILAC = hex('CBBBE0'), SPLIT = hex('493F5C')
const PAGE = [595.28, 841.89], LEFT = 51, RIGHT = PAGE[0] - 51, TOP = 788, BOTTOM = 52
const SIZE = 10, LINE = 12.5, INDENT = 17 // texto de los puntos

// «**a** b» → palabras con su fuente. Una palabra puede mezclar negrita y normal («sala**.»): va en trozos pegados.
function words(text, fonts) {
  const out = []
  let bold = false, glued = false
  for (const part of text.split('**')) {
    part.split(' ').forEach((piece, i) => {
      if (i > 0) glued = false
      if (!piece) return
      const chunk = { text: piece, font: bold ? fonts.bold : fonts.regular }
      if (glued) out.at(-1).push(chunk)
      else out.push([chunk])
      glued = true
    })
    bold = !bold
  }
  return out
}
const wordWidth = (word, size) => word.reduce((sum, { text, font }) => sum + font.widthOfTextAtSize(text, size), 0)

function wrap(text, width, fonts, size) {
  const space = fonts.regular.widthOfTextAtSize(' ', size)
  const lines = [[]]
  let used = 0
  for (const word of words(text, fonts)) {
    const w = wordWidth(word, size)
    if (lines.at(-1).length && used + space + w > width) { lines.push([]); used = 0 }
    used += (lines.at(-1).length ? space : 0) + w
    lines.at(-1).push(word)
  }
  return lines
}

/** @param logos { ragnarok, freeFire }: bytes de los PNG */
export async function buildRulesPdf(format, logos) {
  const pdf = await PDFDocument.create()
  pdf.setTitle('Reglamento oficial de Free Fire · Ragnarok U-Series', { showInWindowTitleBar: true })
  pdf.setLanguage('es-PE')
  const fonts = { regular: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) }
  const ragnarok = await pdf.embedPng(logos.ragnarok), freeFire = await pdf.embedPng(logos.freeFire)
  let page, y

  const write = (text, x, top, { font = fonts.regular, size = SIZE, color = BLACK } = {}) => page.drawText(text, { x, y: top, font, size, color })
  const center = (text, x, top, style) => write(text, x - (style.font ?? fonts.regular).widthOfTextAtSize(text, style.size) / 2, top, style)
  const rule = (top, color, thickness, from = LEFT, to = RIGHT) => page.drawLine({ start: { x: from, y: top }, end: { x: to, y: top }, color, thickness })
  const newPage = () => {
    page = pdf.addPage(PAGE)
    const mark = ragnarok.scaleToFit(425, 425)
    page.drawImage(ragnarok, { ...mark, x: (PAGE[0] - mark.width) / 2, y: (PAGE[1] - mark.height) / 2, opacity: 0.13 })
    write('Torneo ', LEFT, 819, { size: 9, color: GRAY })
    write('Ragnarok U-Series', LEFT + fonts.regular.widthOfTextAtSize('Torneo ', 9), 819, { font: fonts.bold, size: 9, color: GRAY })
    const right = 'Reglamento Oficial: Free Fire'
    write(right, RIGHT - fonts.bold.widthOfTextAtSize(right, 9), 819, { font: fonts.bold, size: 9, color: PURPLE })
    rule(813, BLACK, 0.4); rule(42, BLACK, 0.4)
    center(String(pdf.getPageCount()), PAGE[0] / 2, 28, { size: 10 })
    y = TOP
  }
  const room = (height) => { if (y - height < BOTTOM) newPage() }

  // Párrafo justificado; la última línea queda a la izquierda. `label` va en la sangría de la primera.
  const paragraph = (text, { x = LEFT + INDENT, label, gap = 4 } = {}) => {
    const lines = wrap(text, RIGHT - x, fonts, SIZE)
    room(Math.min(lines.length, 2) * LINE)
    lines.forEach((line, i) => {
      room(LINE)
      if (i === 0 && label) label(y)
      const free = RIGHT - x - line.reduce((sum, word) => sum + wordWidth(word, SIZE), 0)
      const space = i < lines.length - 1 && line.length > 1 ? free / (line.length - 1) : fonts.regular.widthOfTextAtSize(' ', SIZE)
      let at = x
      for (const word of line) {
        for (const { text: piece, font } of word) { write(piece, at, y, { font }); at += font.widthOfTextAtSize(piece, SIZE) }
        at += space
      }
      y -= LINE
    })
    y -= gap
  }

  const table = () => {
    const row = 14.5, width = 320, x = (PAGE[0] - width) / 2, middles = [x + width / 4, x + width * 3 / 4]
    room(row * (POSITION_POINTS.length + 1) + 12)
    y -= 2
    page.drawRectangle({ x, y: y - 4.5, width, height: row, color: PURPLE })
    ;['Posición en la Partida', 'Puntos Otorgados'].forEach((text, i) => center(text, middles[i], y, { font: fonts.bold, size: SIZE, color: WHITE }))
    POSITION_POINTS.forEach((cells, i) => {
      y -= row
      if (i % 2 === 0) page.drawRectangle({ x, y: y - 4.5, width, height: row, color: STRIPE })
      cells.forEach((text, c) => center(text, middles[c], y, { font: i ? fonts.regular : fonts.bold, size: SIZE }))
    })
    rule(y - 5, BLACK, 0.8, x, x + width)
    y -= row + 9
  }

  // Distintivo del torneo relámpago: el mismo escudo y los mismos datos que en la página de Bases.
  const lightningBand = (rounds, top) => {
    const height = 50, base = top - height
    const art = ({ path }, x, at, size, color) => page.drawSvgPath(path, { x, y: at, scale: size / 100, color })
    page.drawRectangle({ x: LEFT, y: base, width: RIGHT - LEFT, height, color: BAND })
    page.drawRectangle({ x: LEFT, y: base - 2, width: RIGHT - LEFT, height: 2, color: AMBER })
    page.drawSvgPath(SHIELD.frame, { x: LEFT + 14, y: top - 8, scale: 34 / 64, borderColor: AMBER, borderWidth: 4 })
    page.drawSvgPath(SHIELD.bolt, { x: LEFT + 14, y: top - 8, scale: 34 / 64, color: AMBER })
    art(TOURNAMENT, LEFT + 60, top - 17, 9, LILAC)
    art(LIGHTNING, LEFT + 60, top - 38, 20, AMBER)
    let x = RIGHT - 14
    for (const [value, label] of [[rounds, rounds === 1 ? 'partida' : 'partidas'], [1, 'sala'], [12, 'equipos']]) {
      x -= fonts.regular.widthOfTextAtSize(label, 9)
      write(label, x, base + 12, { size: 9, color: LILAC })
      let at = x
      for (const digit of String(value)) { art(DIGITS[digit], at, base + 25, 14, WHITE); at += DIGITS[digit].width * 0.14 }
      x -= 12
      page.drawLine({ start: { x, y: base + 11 }, end: { x, y: base + 37 }, color: SPLIT, thickness: 0.8 })
      x -= 12
    }
  }

  newPage()
  const left = ragnarok.scaleToFit(70, 50), right = freeFire.scaleToFit(170, 28)
  const start = (PAGE[0] - left.width - right.width - 76) / 2
  page.drawImage(ragnarok, { ...left, x: start, y: 764 - left.height / 2 })
  page.drawLine({ start: { x: start + left.width + 38, y: 786 }, end: { x: start + left.width + 38, y: 743 }, color: BORDER, thickness: 1 })
  page.drawImage(freeFire, { ...right, x: start + left.width + 76, y: 764 - right.height / 2 })
  center('REGLAMENTO OFICIAL DE COMPETENCIA', PAGE[0] / 2, 719, { font: fonts.bold, size: 14, color: DARK })
  const kind = 'MODALIDAD BATTLE ROYALE ESCUADRAS · GARENA FREE FIRE'
  const kindWidth = fonts.bold.widthOfTextAtSize(kind, 10)
  page.drawRectangle({ x: (PAGE[0] - kindWidth) / 2 - 14, y: 697.5, width: kindWidth + 28, height: 14, color: TINT })
  center(kind, PAGE[0] / 2, 701, { font: fonts.bold, size: 10, color: PURPLE })
  if (format.mode === 'direct') {
    lightningBand(format.rounds, 688)
    y = 612
  } else {
    center('Circuito Oficial Ragnarok U-Series · Versión Vigente', PAGE[0] / 2, 684, { size: 8.5, color: GRAY })
    rule(668, PURPLE, 1.2)
    y = 648
  }

  officialRules(format).forEach(({ title, items }, s) => {
    room(LINE * 4) // un título nunca queda solo al final de la página
    y -= 3
    write(`${s + 1}.  ${title}`, LEFT, y, { font: fonts.bold, size: 10.5, color: PURPLE })
    rule(y - 4, BORDER, 0.4)
    y -= 17
    items.forEach((item, i) => item.forEach((part, p) => {
      const last = p === item.length - 1
      if (part === '@tabla') table()
      else if (Array.isArray(part)) {
        part.forEach((text) => paragraph(text, { x: LEFT + INDENT + 16, gap: 2, label: (top) => page.drawRectangle({ x: LEFT + INDENT + 5, y: top + 2, width: 3.2, height: 3.2, color: BLACK }) }))
        y -= 3
      } else {
        const number = `${s + 1}.${i + 1}`
        paragraph(part, {
          gap: last ? 5 : 3,
          label: p === 0 ? (top) => write(number, LEFT + INDENT - 5 - fonts.bold.widthOfTextAtSize(number, SIZE), top, { font: fonts.bold }) : undefined,
        })
      }
    }))
    y -= 3
  })
  room(LINE)
  center('Comité Organizador y Arbitral · Ragnarok U-Series · Todos los derechos reservados.', PAGE[0] / 2, y - 8, { size: 8.5, color: GRAY })
  return pdf.save()
}
