import JsBarcode from 'jsbarcode'
import type { LabelRenderData } from '../types/label'
import { formatBRLValue, wrapUppercaseWords } from './formatters'

export const LABEL_WIDTH = 400
export const LABEL_HEIGHT = 240
export const DUAL_80MM_WIDTH = 576
export const DUAL_80MM_HEIGHT = 240
const DUAL_HALF_WIDTH = 280
const DUAL_GAP_WIDTH = 16
const SAFE_BOTTOM_MARGIN = 16

/**
 * Renderiza uma etiqueta de gôndola 50x30mm (400x240px @ 203 DPI) em um canvas.
 */
export function renderLabelToCanvas(
  canvas: HTMLCanvasElement,
  data: LabelRenderData
): void {
  canvas.width = LABEL_WIDTH
  canvas.height = LABEL_HEIGHT

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, LABEL_WIDTH, LABEL_HEIGHT)
  ctx.imageSmoothingEnabled = false

  drawLabelInRegion(ctx, data, 0, LABEL_WIDTH, LABEL_HEIGHT, false)
}

/**
 * Renderiza até 2 etiquetas lado a lado em 576x240px (72mm x 30mm @ 203 DPI)
 * para bobina de 80mm (ex: Elgin i9), com linha pontilhada de corte no centro.
 */
export function renderDual80mmToCanvas(
  canvas: HTMLCanvasElement,
  left: LabelRenderData,
  right?: LabelRenderData | null
): void {
  canvas.width = DUAL_80MM_WIDTH
  canvas.height = DUAL_80MM_HEIGHT

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, DUAL_80MM_WIDTH, DUAL_80MM_HEIGHT)
  ctx.imageSmoothingEnabled = false

  drawLabelInRegion(ctx, left, 0, DUAL_HALF_WIDTH, DUAL_80MM_HEIGHT, true)

  if (right) {
    // Linha pontilhada vertical no centro para guiar o corte com tesoura
    const centerX = DUAL_HALF_WIDTH + DUAL_GAP_WIDTH / 2
    ctx.save()
    ctx.strokeStyle = '#9CA3AF'
    ctx.lineWidth = 1.5
    ctx.setLineDash([5, 5])
    ctx.beginPath()
    ctx.moveTo(centerX, 6)
    ctx.lineTo(centerX, DUAL_80MM_HEIGHT - 6)
    ctx.stroke()
    ctx.restore()

    drawLabelInRegion(
      ctx,
      right,
      DUAL_HALF_WIDTH + DUAL_GAP_WIDTH,
      DUAL_HALF_WIDTH,
      DUAL_80MM_HEIGHT,
      true
    )
  }
}

function drawLabelInRegion(
  ctx: CanvasRenderingContext2D,
  data: LabelRenderData,
  offsetX: number,
  regionWidth: number,
  regionHeight: number,
  compact: boolean
): void {
  const sidePad = compact ? 8 : 14
  const centerX = offsetX + regionWidth / 2
  const usableWidth = regionWidth - sidePad * 2

  let cursorY = 6

  // 1. Tarja preta "OFERTA" (se ativo)
  if (data.is_promo) {
    const bannerH = compact ? 20 : 24
    ctx.fillStyle = '#000000'
    ctx.fillRect(offsetX + sidePad, cursorY, usableWidth, bannerH)

    ctx.fillStyle = '#FFFFFF'
    ctx.font = `800 ${compact ? 13 : 16}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('OFERTA', centerX, cursorY + bannerH / 2 + 1)

    cursorY += bannerH + 4
  }

  // 2. Descrição opcional (MAIÚSCULO, máx. 2 linhas sem cortar palavras)
  const descTrimmed = data.descricao.trim()
  if (descTrimmed) {
    const descFontSize = compact ? 13 : 16
    const lineHeight = compact ? 15 : 18
    ctx.fillStyle = '#000000'
    ctx.font = `700 ${descFontSize}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    const lines = wrapUppercaseWords(descTrimmed, usableWidth, ctx, 2)
    for (const line of lines) {
      ctx.fillText(line, centerX, cursorY)
      cursorY += lineHeight
    }
    cursorY += 4
  } else if (!data.is_promo) {
    cursorY += 4
  }

  const priceBottomY = regionHeight - SAFE_BOTTOM_MARGIN

  // 3. Código de barras compacto logo abaixo da descrição (libera espaço para preço gigante)
  const cleanEan = data.ean.replace(/\D/g, '')
  const minPriceReserve = compact ? 64 : 84
  const maxBarcodeH = Math.max(46, priceBottomY - cursorY - minPriceReserve)
  const digitFontSize = compact ? 12 : 13
  const barHeight = Math.max(
    28,
    Math.min(compact ? 36 : 42, maxBarcodeH - digitFontSize - 6)
  )

  if (cleanEan.length > 0) {
    const barcodeCanvas = document.createElement('canvas')
    const rendered = tryRenderBarcode(barcodeCanvas, cleanEan, barHeight, digitFontSize)

    if (rendered) {
      const scale =
        barcodeCanvas.width > usableWidth ? usableWidth / barcodeCanvas.width : 1
      const drawW = Math.round(barcodeCanvas.width * scale)
      const drawH = Math.round(barcodeCanvas.height * scale)
      const drawX = Math.round(centerX - drawW / 2)
      const drawY = Math.round(cursorY)

      ctx.drawImage(barcodeCanvas, drawX, drawY, drawW, drawH)
      cursorY += drawH + 4
    }
  } else {
    ctx.fillStyle = '#9CA3AF'
    ctx.font = `600 ${compact ? 11 : 13}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      'DIGITE OU BIPE UM EAN',
      centerX,
      cursorY + maxBarcodeH / 2
    )
    cursorY += maxBarcodeH
  }

  // 4. Preço gigante na base ("R$" menor + valor grande preenchendo o espaço)
  const availablePriceH = Math.max(36, priceBottomY - cursorY)
  const valueText = formatBRLValue(data.preco)
  const currencyText = 'R$'

  // Dígitos ocupam ~72% do em-square, então podemos usar até ~1.12x a altura útil
  let valueFontSize = Math.min(
    compact ? 78 : 108,
    Math.floor(availablePriceH * 1.12)
  )
  let currencyFontSize = Math.max(14, Math.round(valueFontSize * 0.3))
  let gap = compact ? 4 : 6

  const measurePriceBlock = () => {
    ctx.font = `800 ${currencyFontSize}px system-ui, -apple-system, sans-serif`
    const cw = ctx.measureText(currencyText).width
    ctx.font = `900 ${valueFontSize}px system-ui, -apple-system, sans-serif`
    const vw = ctx.measureText(valueText).width
    return { cw, vw, total: cw + gap + vw }
  }

  let metrics = measurePriceBlock()
  while (metrics.total > usableWidth && valueFontSize > 24) {
    valueFontSize -= 2
    currencyFontSize = Math.max(13, Math.round(valueFontSize * 0.3))
    gap = compact ? 3 : 5
    metrics = measurePriceBlock()
  }

  const startX = Math.round(centerX - metrics.total / 2)
  ctx.fillStyle = '#000000'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'

  // "R$" menor alinhado próximo à base dos dígitos grandes
  ctx.font = `800 ${currencyFontSize}px system-ui, -apple-system, sans-serif`
  ctx.fillText(currencyText, startX, priceBottomY - Math.round(valueFontSize * 0.14))

  // Valor gigante em negrito
  ctx.font = `900 ${valueFontSize}px system-ui, -apple-system, sans-serif`
  ctx.fillText(valueText, Math.round(startX + metrics.cw + gap), priceBottomY)
}

function tryRenderBarcode(
  target: HTMLCanvasElement,
  code: string,
  barHeight: number,
  fontSize: number
): boolean {
  const preferredFormat =
    code.length === 13 ? 'EAN13' : code.length === 8 ? 'EAN8' : 'CODE128'

  const formatsToTry =
    preferredFormat === 'CODE128' ? ['CODE128'] : [preferredFormat, 'CODE128']

  for (const format of formatsToTry) {
    try {
      JsBarcode(target, code, {
        format,
        width: 2,
        height: barHeight,
        displayValue: true,
        fontSize,
        fontOptions: 'bold',
        font: 'monospace',
        textMargin: 2,
        margin: 0,
        background: '#FFFFFF',
        lineColor: '#000000',
      })
      return true
    } catch {
      // Tenta próximo formato se o dígito verificador ainda estiver incompleto
    }
  }
  return false
}

/**
 * Gera um canvas offscreen 50x30mm pronto para impressão Bluetooth.
 */
export function createRenderedLabelCanvas(data: LabelRenderData): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  renderLabelToCanvas(canvas, data)
  return canvas
}

/**
 * Gera um canvas offscreen 80mm (2 etiquetas lado a lado) para Elgin i9 / Windows.
 */
export function createDual80mmCanvas(
  left: LabelRenderData,
  right?: LabelRenderData | null
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  renderDual80mmToCanvas(canvas, left, right)
  return canvas
}

/**
 * Baixa o canvas como PNG.
 */
export function downloadLabelPng(canvas: HTMLCanvasElement, ean: string): void {
  const link = document.createElement('a')
  const safeEan = ean.replace(/\D/g, '') || 'etiqueta'
  link.download = `origami-${safeEan}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}
