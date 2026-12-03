import { useEffect, useRef } from 'react'
import { Download, Layers, Printer, Trash2, Zap } from 'lucide-react'
import type { LabelRenderData, PrinterMode } from '../types/label'
import { formatBRLValue } from '../utils/formatters'
import {
  DUAL_80MM_HEIGHT,
  DUAL_80MM_WIDTH,
  LABEL_HEIGHT,
  LABEL_WIDTH,
  downloadLabelPng,
  renderDual80mmToCanvas,
  renderLabelToCanvas,
} from '../utils/labelCanvas'
import { isWebBluetoothSupported } from '../services/bluetoothPrinter'

interface LabelPreviewProps {
  ean: string
  descricao: string
  preco: number
  isPromo: boolean
  copies: number
  isPrinting: boolean
  printerMode: PrinterMode
  queuedLeft: LabelRenderData | null
  autoPrintOnScan: boolean
  onToggleAutoPrint: () => void
  onPrintAndSave: (canvas: HTMLCanvasElement, forcePrintSingle?: boolean) => void
  onPrintQueuedOnly: () => void
  onClearQueue: () => void
}

export function LabelPreview({
  ean,
  descricao,
  preco,
  isPromo,
  copies,
  isPrinting,
  printerMode,
  queuedLeft,
  autoPrintOnScan,
  onToggleAutoPrint,
  onPrintAndSave,
  onPrintQueuedOnly,
  onClearQueue,
}: LabelPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const btSupported = isWebBluetoothSupported()
  const isDesktop80 = printerMode === 'desktop_80_2col'

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const currentData: LabelRenderData = {
      ean,
      descricao,
      preco,
      is_promo: isPromo,
    }

    if (isDesktop80) {
      if (queuedLeft) {
        renderDual80mmToCanvas(canvas, queuedLeft, currentData)
      } else if (copies >= 2) {
        renderDual80mmToCanvas(canvas, currentData, currentData)
      } else {
        renderDual80mmToCanvas(canvas, currentData, null)
      }
    } else {
      renderLabelToCanvas(canvas, currentData)
    }
  }, [ean, descricao, preco, isPromo, isDesktop80, queuedLeft, copies])

  const handlePrintClick = (forceSingle = false) => {
    if (!canvasRef.current) return
    onPrintAndSave(canvasRef.current, forceSingle)
  }

  const handleDownloadPng = () => {
    if (!canvasRef.current) return
    downloadLabelPng(canvasRef.current, ean)
  }

  const getDesktopMainLabel = () => {
    if (isPrinting) return 'IMPRIMINDO...'
    if (queuedLeft) {
      return copies > 1
        ? `FECHAR PAR + IMPRIMIR (${copies + 1}x)`
        : 'IMPRIMIR PAR (2x) E SALVAR'
    }
    if (copies >= 2) {
      return `IMPRIMIR ${copies}x (2 POR LINHA) E SALVAR`
    }
    return 'ADICIONAR À FILA (1/2) E SALVAR'
  }

  return (
    <section className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold tracking-wide text-neutral-500 uppercase">
          {isDesktop80
            ? 'Pré-visualização (80 mm • 2 por linha)'
            : 'Pré-visualização (50 × 30 mm)'}
        </span>

        {!isDesktop80 && (
          <button
            type="button"
            onClick={onToggleAutoPrint}
            aria-pressed={autoPrintOnScan}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
              autoPrintOnScan
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-neutral-100 text-neutral-600'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            Auto-imprimir ao bipar
          </button>
        )}
      </div>

      {/* Status da Fila Dupla (apenas modo 80mm Desktop) */}
      {isDesktop80 && queuedLeft && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
          <div className="flex min-w-0 items-center gap-2">
            <Layers className="h-4 w-4 shrink-0 text-emerald-600" />
            <div className="min-w-0">
              <p className="truncate font-bold">
                1ª na fila: {queuedLeft.descricao || `EAN ${queuedLeft.ean}`}
              </p>
              <p className="text-[11px] text-emerald-800">
                R$ {formatBRLValue(queuedLeft.preco)} • Bipe a 2ª para imprimir juntas
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onPrintQueuedOnly}
              disabled={isPrinting}
              className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white active:scale-95"
            >
              Imprimir só 1
            </button>
            <button
              type="button"
              onClick={onClearQueue}
              disabled={isPrinting}
              aria-label="Limpar fila"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-emerald-800 hover:bg-emerald-200/60"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Canvas Preview */}
      <div className="flex justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-100/80 p-3">
        <canvas
          ref={canvasRef}
          width={isDesktop80 ? DUAL_80MM_WIDTH : LABEL_WIDTH}
          height={isDesktop80 ? DUAL_80MM_HEIGHT : LABEL_HEIGHT}
          className={`h-auto w-full rounded-md border border-neutral-200 bg-white shadow-sm ${
            isDesktop80 ? 'max-w-[440px]' : 'max-w-[340px]'
          }`}
        />
      </div>

      {/* Botão principal */}
      <button
        type="button"
        onClick={() => handlePrintClick(false)}
        disabled={isPrinting || !ean.trim()}
        className="flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-neutral-900 text-sm font-extrabold tracking-wide text-white shadow-sm transition-transform active:scale-98 disabled:opacity-40 sm:text-base"
      >
        <Printer className="h-5 w-5" />
        {isDesktop80
          ? getDesktopMainLabel()
          : isPrinting
            ? 'IMPRIMINDO...'
            : `IMPRIMIR E SALVAR${copies > 1 ? ` (${copies}x)` : ''}`}
      </button>

      {/* Ação secundária rápida no modo 80mm quando não há par ainda */}
      {isDesktop80 && !queuedLeft && copies === 1 && (
        <button
          type="button"
          onClick={() => handlePrintClick(true)}
          disabled={isPrinting || !ean.trim()}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white text-xs font-bold text-neutral-800 transition-colors hover:bg-neutral-50 active:scale-98 disabled:opacity-40"
        >
          <Printer className="h-4 w-4" />
          Imprimir só esta agora (sem aguardar par)
        </button>
      )}

      {/* Fallback PNG */}
      <button
        type="button"
        onClick={handleDownloadPng}
        disabled={!ean.trim()}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-bold text-neutral-700 transition-colors hover:bg-neutral-100 active:scale-98 disabled:opacity-40"
      >
        <Download className="h-4 w-4" />
        {isDesktop80
          ? 'Baixar PNG (80mm)'
          : btSupported
            ? 'Baixar PNG (50×30mm)'
            : 'Web Bluetooth indisponível — Baixar PNG (50×30mm)'}
      </button>
    </section>
  )
}
