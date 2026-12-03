import * as XLSX from 'xlsx'
import type { BatchQueueItem, StoreCode } from '../types/label'

function parseBrazilianPrice(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : 0
  }
  const str = String(raw ?? '').trim()
  if (!str) return 0
  // Remove "R$" e espaços; trata separador decimal brasileiro (vírgula)
  const cleaned = str.replace(/R\$\s?/gi, '').trim()
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned
  const num = parseFloat(normalized)
  return Number.isFinite(num) && num >= 0 ? num : 0
}

function normalizeHeader(val: unknown): string {
  return String(val ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function isCrystalReportsRow(row: unknown[]): boolean {
  if (row.length < 11) return false
  const c3 = normalizeHeader(row[3])
  const c4 = normalizeHeader(row[4])
  const c5 = normalizeHeader(row[5])
  return (
    c3.includes('produto') &&
    (c4.includes('codigo') || c4.includes('barra') || c4.includes('ean')) &&
    (c5.includes('pco') || c5.includes('venda') || c5.includes('preco'))
  )
}

function decodeTextBuffer(buffer: ArrayBuffer): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
  if (!utf8.includes('\uFFFD')) return utf8
  try {
    return new TextDecoder('windows-1252').decode(buffer)
  } catch {
    return utf8
  }
}

export async function parseSpreadsheetToBatchItems(
  file: File,
  store: StoreCode
): Promise<BatchQueueItem[]> {
  const buffer = await file.arrayBuffer()
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''

  let workbook: XLSX.WorkBook
  if (ext === 'csv' || ext === 'txt') {
    const text = decodeTextBuffer(buffer)
    workbook = XLSX.read(text, { type: 'string', raw: true })
  } else {
    workbook = XLSX.read(buffer, { type: 'array' })
  }

  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) return []

  const sheet = workbook.Sheets[firstSheetName]
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  })

  if (rows.length === 0) return []

  const batchItems: BatchQueueItem[] = []
  const nowPrefix = `local-${Date.now()}`

  // 1. Verifica se é o formato de relatório ERP (Crystal Reports) com 12 colunas
  const hasCrystalFormat = rows.some(
    (r) => Array.isArray(r) && isCrystalReportsRow(r)
  )

  if (hasCrystalFormat) {
    rows.forEach((row, idx) => {
      if (!Array.isArray(row) || row.length < 10) return
      const ean = String(row[8] ?? '').replace(/\D/g, '')
      if (!ean) return

      const descricao = String(row[7] ?? '').trim()
      const regularPrice = parseBrazilianPrice(row[9])
      const promoPrice = parseBrazilianPrice(row[10])
      const isPromo = promoPrice > 0
      const finalPrice = isPromo ? promoPrice : regularPrice
      const qtyRaw = parseInt(String(row[11] ?? '1').replace(/\D/g, ''), 10)
      const quantidade = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1
      const dateStr = String(row[1] ?? '').trim()

      batchItems.push({
        id: `${nowPrefix}-${idx}`,
        lote_nome: dateStr ? `Tabela ${dateStr}` : file.name,
        loja_destino: store,
        ean,
        descricao,
        preco: finalPrice,
        is_promo: isPromo,
        quantidade,
        status: 'pendente',
      })
    })
    return batchItems
  }

  // 2. Planilha tabular comum com linha de cabeçalho (Excel ou CSV simples)
  let headerRowIdx = -1
  let colMap = {
    ean: -1,
    descricao: -1,
    preco: -1,
    promo: -1,
    quantidade: -1,
  }

  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const row = rows[r]
    if (!Array.isArray(row)) continue
    const headers = row.map(normalizeHeader)

    const eanIdx = headers.findIndex((h) =>
      /ean|codigo.*barra|cod.*barra|barras/.test(h)
    )
    const descIdx = headers.findIndex((h) =>
      /produto|descricao|nome/.test(h)
    )
    const precoIdx = headers.findIndex((h) =>
      /pco|preco|valor/.test(h)
    )
    const promoIdx = headers.findIndex((h) => /promo|oferta/.test(h))
    const qtyIdx = headers.findIndex((h) => /qtd|quant|copia/.test(h))

    if (eanIdx !== -1 && (precoIdx !== -1 || descIdx !== -1)) {
      headerRowIdx = r
      colMap = {
        ean: eanIdx,
        descricao: descIdx,
        preco: precoIdx,
        promo: promoIdx,
        quantidade: qtyIdx,
      }
      break
    }
  }

  if (headerRowIdx === -1) return []

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!Array.isArray(row)) continue
    const ean = String(row[colMap.ean] ?? '').replace(/\D/g, '')
    if (!ean) continue

    const descricao =
      colMap.descricao >= 0 ? String(row[colMap.descricao] ?? '').trim() : ''
    const regularPrice =
      colMap.preco >= 0 ? parseBrazilianPrice(row[colMap.preco]) : 0
    const promoPrice =
      colMap.promo >= 0 ? parseBrazilianPrice(row[colMap.promo]) : 0
    const isPromo = promoPrice > 0
    const finalPrice = isPromo ? promoPrice : regularPrice

    const qtyRaw =
      colMap.quantidade >= 0
        ? parseInt(String(row[colMap.quantidade] ?? '1').replace(/\D/g, ''), 10)
        : 1
    const quantidade = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1

    batchItems.push({
      id: `${nowPrefix}-${r}`,
      lote_nome: file.name.replace(/\.[^.]+$/, ''),
      loja_destino: store,
      ean,
      descricao,
      preco: finalPrice,
      is_promo: isPromo,
      quantidade,
      status: 'pendente',
    })
  }

  return batchItems
}
