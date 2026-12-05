import { buildPdf, pdfPageSize, type TextOp } from './simplePdf.ts'

const MAX_WIDTH = pdfPageSize.width - 100

function wrap(text: string, size: number, maxWidth = MAX_WIDTH): string[] {
  const perChar = size * 0.5 // grov uppskattning för Helvetica
  const maxChars = Math.max(20, Math.floor(maxWidth / perChar))
  const words = text.split(' ')
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length > maxChars) {
      if (current) lines.push(current)
      current = word
    } else {
      current = candidate
    }
  }
  if (current) lines.push(current)
  return lines
}

export interface CalendarPdfMonth {
  monthName: string
  forodla: PdfCrop[]
  direktsa: PdfCrop[]
  planteraUt: PdfCrop[]
  skorda: PdfCrop[]
}

type PdfCrop = { name: string; weekLabel: string }

export function renderCalendarPdf(zone: number, year: number, plan: CalendarPdfMonth[]): Uint8Array {
  const pages: TextOp[][] = []
  let ops: TextOp[] = []
  let y = pdfPageSize.height - 70

  const newPage = () => {
    if (ops.length) pages.push(ops)
    ops = []
    y = pdfPageSize.height - 70
  }
  const line = (text: string, size: number, bold = false, gray = 0, gap = 6) => {
    if (y < 70) newPage()
    ops.push({ text, x: 50, y, size, bold, gray })
    y -= size + gap
  }

  line(`Odlingskalender ${year}`, 26, true)
  line(`Klimatzon ${zone} · Odlingsdagboken.com`, 12, false, 0.35, 16)
  for (const paragraph of wrap(
    'Kalendern visar ungefärliga månader för förodling, utplantering, direktsådd och skörd i din zon. Väder och läge påverkar alltid – anteckna vad som faktiskt fungerade hos dig.',
    11,
  )) {
    line(paragraph, 11, false, 0.35, 3)
  }
  y -= 12

  plan.forEach(month => {
    if (y < 200) newPage()
    line(month.monthName.charAt(0).toUpperCase() + month.monthName.slice(1), 16, true, 0, 8)
    const sections: Array<[string, PdfCrop[]]> = [
      ['Förodla inomhus', month.forodla],
      ['Direktså', month.direktsa],
      ['Plantera ut', month.planteraUt],
      ['Skörda', month.skorda],
    ]
    let empty = true
    for (const [label, crops] of sections) {
      if (!crops.length) continue
      empty = false
      const rows = wrap(`${label}: ${crops.map(crop => `${crop.name} (${crop.weekLabel})`).join(', ')}`, 10.5)
      rows.forEach((row, rowIndex) => line(row, 10.5, false, rowIndex === 0 ? 0.15 : 0.4, 2))
      y -= 2
    }
    if (empty) line('Vila, planera och gå igenom fröförrådet.', 10.5, false, 0.4, 2)
    y -= 10
  })

  newPage()
  return buildPdf(pages)
}
