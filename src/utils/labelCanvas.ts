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
    const bannerH = compact ? 22 : 26
    ctx.fillStyle = '#000000'
    ctx.fillRect(offsetX + sidePad, cursorY, usableWidth, bannerH)

    ctx.fillStyle = '#FFFFFF'
    ctx.font = `800 ${compact ? 14 : 17}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('OFERTA', centerX, cursorY + bannerH / 2 + 1)

    cursorY += bannerH + (compact ? 4 : 5)
  }

  // 2. Descrição opcional (MAIÚSCULO, máx. 2 linhas sem cortar palavras)
  const descTrimmed = data.descricao.trim()
  if (descTrimmed) {
    const descFontSize = compact ? 14 : 18
    const lineHeight = compact ? 16 : 20
    ctx.fillStyle = '#000000'
    ctx.font = `700 ${descFontSize}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    const lines = wrapUppercaseWords(descTrimmed, usableWidth, ctx, 2)
    for (const line of lines) {
      ctx.fillText(line, centerX, cursorY)
      cursorY += lineHeight
    }
    cursorY += 3
  } else if (!data.is_promo) {
    cursorY += 8
  }

  // 3. Preço na base com margem inferior segura de 16px
  const priceText = `R$ ${formatBRLValue(data.preco)}`
  const priceBottomY = regionHeight - SAFE_BOTTOM_MARGIN
  const priceFontSize = compact ? 32 : 42
  ctx.fillStyle = '#000000'
  ctx.font = `900 ${priceFontSize}px system-ui, -apple-system, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.fillText(priceText, centerX, priceBottomY)

  const priceTopY = priceBottomY - (compact ? 35 : 44)

  // 4. Código de barras no espaço central disponível
  const cleanEan = data.ean.replace(/\D/g, '')
  const availableBarcodeH = Math.max(42, priceTopY - cursorY - 4)
  const digitFontSize = compact ? 13 : 15
  const barHeight = Math.max(
    28,
    Math.min(compact ? 64 : 72, availableBarcodeH - digitFontSize - 6)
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
      const drawY = Math.round(cursorY + (availableBarcodeH - drawH) / 2)

      ctx.drawImage(barcodeCanvas, drawX, drawY, drawW, drawH)
    }
  } else {
    ctx.fillStyle = '#9CA3AF'
    ctx.font = `600 ${compact ? 11 : 13}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      'DIGITE OU BIPE UM EAN',
      centerX,
      cursorY + availableBarcodeH / 2
    )
  }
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
