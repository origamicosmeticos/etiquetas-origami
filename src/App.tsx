import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { Header } from './components/Header'
import { BatchBanner } from './components/BatchBanner'
import { BatchModal } from './components/BatchModal'
import { BarcodeScanner } from './components/BarcodeScanner'
import { LabelForm } from './components/LabelForm'
import { LabelPreview } from './components/LabelPreview'
import { LoginScreen } from './components/LoginScreen'
import { SettingsModal } from './components/SettingsModal'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import {
  bluetoothPrinter,
  isWebBluetoothSupported,
} from './services/bluetoothPrinter'
import { printDualCanvasesViaWindows } from './services/desktopPrinter'
import {
  fetchOpenBeautyFactsName,
  fetchPendingBatches,
  fetchSupabaseCatalogItem,
  getLocalCatalogItem,
  getPrinterSettings,
  getStoredStore,
  savePrinterSettings,
  saveStoredStore,
  upsertCatalogItem,
} from './services/catalogService'
import type {
  BatchQueueItem,
  LabelRenderData,
  PrinterSettings,
  StoreCode,
} from './types/label'
import {
  createDual80mmCanvas,
  createRenderedLabelCanvas,
} from './utils/labelCanvas'
import { parseSpreadsheetToBatchItems } from './utils/spreadsheetImport'

interface ToastState {
  id: number
  message: string
  type: 'info' | 'success' | 'error'
}

export function App() {
  const [authChecking, setAuthChecking] = useState(isSupabaseConfigured)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [batchSyncError, setBatchSyncError] = useState<string | null>(null)

  const [store, setStore] = useState<StoreCode>(() => getStoredStore())
  const [settings, setSettings] = useState<PrinterSettings>(() =>
    getPrinterSettings()
  )

  // Bluetooth state
  const [btConnected, setBtConnected] = useState(bluetoothPrinter.isConnected)
  const [btConnecting, setBtConnecting] = useState(false)
  const [btDeviceName, setBtDeviceName] = useState(bluetoothPrinter.deviceName)

  // Batch queue state
  const [batchItems, setBatchItems] = useState<BatchQueueItem[]>([])
  const [batchModalOpen, setBatchModalOpen] = useState(false)
  const [settingsModalOpen, setSettingsModalOpen] = useState(false)

  // Single label state
  const [ean, setEan] = useState('')
  const [descricao, setDescricao] = useState('')
  const [preco, setPreco] = useState(0)
  const [isPromo, setIsPromo] = useState(false)
  const [copies, setCopies] = useState(1)
  const [lastEditStore, setLastEditStore] = useState<string | undefined>()
  const [lastEditAt, setLastEditAt] = useState<string | undefined>()
  const [isSearching, setIsSearching] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const [focusPriceSignal, setFocusPriceSignal] = useState(0)
  const [focusEanSignal, setFocusEanSignal] = useState(0)

  // Fila dupla para modo Desktop 80mm (Elgin i9)
  const [queuedLeft, setQueuedLeft] = useState<LabelRenderData | null>(null)

  const [toast, setToast] = useState<ToastState | null>(null)
  const lookupSeqRef = useRef(0)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const isDesktop80 = settings.printerMode === 'desktop_80_2col'

  const showToast = useCallback(
    (message: string, type: 'info' | 'success' | 'error' = 'info') => {
      const id = Date.now()
      setToast({ id, message, type })
      window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr))
      }, 3200)
    },
    []
  )

  useEffect(() => {
    const unsubscribe = bluetoothPrinter.onDisconnect(() => {
      setBtConnected(false)
      showToast('Impressora Bluetooth desconectada.', 'info')
    })
    return unsubscribe
  }, [showToast])

  // Autenticação Supabase Auth (mantém sessão salva automaticamente no aparelho)
  useEffect(() => {
    if (!supabase) {
      setAuthChecking(false)
      return
    }
    let active = true
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        setUserEmail(data.session?.user?.email ?? null)
        setAuthChecking(false)
      })
      .catch(() => {
        if (!active) return
        setAuthChecking(false)
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      setUserEmail(session?.user?.email ?? null)
      setAuthChecking(false)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const reloadPendingBatches = useCallback(async (targetStore: StoreCode) => {
    const res = await fetchPendingBatches(targetStore)
    setBatchItems(res.items)
    setBatchSyncError(res.error ?? null)
  }, [])

  // Consulta lotes pendentes ao abrir, logar ou trocar de loja
  useEffect(() => {
    if (isSupabaseConfigured && !userEmail) return
    let active = true
    fetchPendingBatches(store).then((res) => {
      if (!active) return
      setBatchItems(res.items)
      setBatchSyncError(res.error ?? null)
    })
    return () => {
      active = false
    }
  }, [store, userEmail])

  const totalPendingLabels = useMemo(
    () =>
      batchItems.reduce((sum, item) => sum + Math.max(1, item.quantidade), 0),
    [batchItems]
  )

  const handleSelectStore = (nextStore: StoreCode) => {
    setStore(nextStore)
    saveStoredStore(nextStore)
  }

  const handleUpdateSettings = (next: PrinterSettings) => {
    setSettings(next)
    savePrinterSettings(next)
  }

  const connectBluetooth = useCallback(async (): Promise<boolean> => {
    if (!isWebBluetoothSupported()) {
      showToast(
        'Web Bluetooth não suportado neste navegador. Use o botão Baixar PNG.',
        'error'
      )
      return false
    }
    setBtConnecting(true)
    try {
      const name = await bluetoothPrinter.connect()
      setBtConnected(true)
      setBtDeviceName(name)
      showToast(`Conectado a ${name}`, 'success')
      return true
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao conectar Bluetooth.'
      if (!msg.toLowerCase().includes('cancel')) {
        showToast(msg, 'error')
      }
      return false
    } finally {
      setBtConnecting(false)
    }
  }, [showToast])

  const handleToggleBluetooth = async () => {
    if (btConnected) {
      bluetoothPrinter.disconnect()
      setBtConnected(false)
      showToast('Impressora desconectada.', 'info')
    } else {
      await connectBluetooth()
    }
  }

  const printCopiesToBluetooth = useCallback(
    async (canvas: HTMLCanvasElement, count: number) => {
      for (let i = 0; i < count; i++) {
        await bluetoothPrinter.printCanvas(canvas, settings.feedLines)
        if (i < count - 1) {
          await new Promise((r) => setTimeout(r, 250))
        }
      }
    },
    [settings.feedLines]
  )

  const handleLookupEan = useCallback(
    async (rawEan: string) => {
      const cleanEan = rawEan.replace(/\D/g, '')
      if (!cleanEan) return

      setEan(cleanEan)
      const seq = ++lookupSeqRef.current

      // 1. Cache local instantâneo
      const local = getLocalCatalogItem(cleanEan)
      if (local) {
        setDescricao(local.descricao)
        setPreco(local.preco)
        setIsPromo(local.is_promo)
        setLastEditStore(local.loja_ultima_edicao)
        setLastEditAt(local.updated_at)
        if (local.descricao.trim()) {
          setFocusPriceSignal((s) => s + 1)
        }
      } else {
        setDescricao('')
        setPreco(0)
        setIsPromo(false)
        setLastEditStore(undefined)
        setLastEditAt(undefined)
      }

      // 2. Busca paralela no Supabase (prioriza sempre dado mais recente)
      setIsSearching(true)
      try {
        const remote = await fetchSupabaseCatalogItem(cleanEan)
        if (seq !== lookupSeqRef.current) return

        if (remote) {
          setDescricao(remote.descricao)
          setPreco(remote.preco)
          setIsPromo(remote.is_promo)
          setLastEditStore(remote.loja_ultima_edicao)
          setLastEditAt(remote.updated_at)
          if (remote.descricao.trim()) {
            setFocusPriceSignal((s) => s + 1)
          }

          if (
            !isDesktop80 &&
            settings.autoPrintOnScan &&
            bluetoothPrinter.isConnected
          ) {
            const canvas = createRenderedLabelCanvas({
              ean: cleanEan,
              descricao: remote.descricao,
              preco: remote.preco,
              is_promo: remote.is_promo,
            })
            await printCopiesToBluetooth(canvas, copies)
            showToast(`Auto-impresso (${copies}x)`, 'success')
          }
          return
        }

        // 3. Fallback OpenBeautyFacts se não existir no Supabase
        if (!local?.descricao) {
          const suggestedName = await fetchOpenBeautyFactsName(cleanEan)
          if (seq !== lookupSeqRef.current) return
          if (suggestedName) {
            setDescricao(suggestedName)
            setFocusPriceSignal((s) => s + 1)
          }
        }
      } finally {
        if (seq === lookupSeqRef.current) {
          setIsSearching(false)
        }
      }
    },
    [copies, isDesktop80, printCopiesToBluetooth, settings.autoPrintOnScan, showToast]
  )

  const resetForNextDesktopScan = () => {
    setEan('')
    setDescricao('')
    setPreco(0)
    setIsPromo(false)
    setCopies(1)
    setLastEditStore(undefined)
    setLastEditAt(undefined)
    setFocusEanSignal((s) => s + 1)
  }

  const handlePrintAndSave = async (
    canvas?: HTMLCanvasElement,
    forceSingle = false
  ) => {
    const cleanEan = ean.replace(/\D/g, '')
    if (!cleanEan) {
      showToast('Informe ou bipe um código EAN.', 'error')
      return
    }

    const currentLabel: LabelRenderData = {
      ean: cleanEan,
      descricao: descricao.trim(),
      preco,
      is_promo: isPromo,
    }

    setIsPrinting(true)
    try {
      // Upsert no Supabase + atualização localStorage
      const { savedRemote, item, error } = await upsertCatalogItem({
        ean: cleanEan,
        descricao: currentLabel.descricao,
        preco,
        is_promo: isPromo,
        loja_ultima_edicao: store,
      })

      setLastEditStore(item.loja_ultima_edicao)
      setLastEditAt(item.updated_at)

      if (error) {
        showToast(`Salvo localmente (Supabase: ${error})`, 'info')
      }

      // Fluxo Desktop 80mm (Elgin i9 USB - 2 por linha)
      if (isDesktop80) {
        if (!forceSingle && copies === 1 && !queuedLeft) {
          setQueuedLeft(currentLabel)
          resetForNextDesktopScan()
          showToast(
            '1ª etiqueta salva na fila! Bipe a próxima para fechar o par.',
            'info'
          )
          return
        }

        const queueToPrint: LabelRenderData[] = []
        if (queuedLeft) {
          queueToPrint.push(queuedLeft)
        }
        for (let i = 0; i < copies; i++) {
          queueToPrint.push(currentLabel)
        }

        const strips: HTMLCanvasElement[] = []
        for (let i = 0; i < queueToPrint.length; i += 2) {
          strips.push(
            createDual80mmCanvas(queueToPrint[i], queueToPrint[i + 1] ?? null)
          )
        }

        await printDualCanvasesViaWindows(strips)
        setQueuedLeft(null)
        resetForNextDesktopScan()
        showToast(
          `Enviado (${strips.length} ${strips.length === 1 ? 'tira' : 'tiras'} 80mm) e ${savedRemote ? 'salvo' : 'salvo localmente'}!`,
          'success'
        )
        return
      }

      // Fluxo Mobile 58mm Bluetooth
      if (!bluetoothPrinter.isConnected) {
        if (!isWebBluetoothSupported()) {
          showToast(
            savedRemote
              ? 'Salvo! Use "Baixar PNG" (navegador sem Web Bluetooth).'
              : 'Salvo localmente! Use "Baixar PNG" para exportar.',
            'info'
          )
          return
        }
        const connected = await connectBluetooth()
        if (!connected) return
      }

      const targetCanvas = canvas ?? createRenderedLabelCanvas(currentLabel)
      await printCopiesToBluetooth(targetCanvas, copies)
      showToast(
        `Impresso ${copies}x e ${savedRemote ? 'salvo no catálogo' : 'salvo localmente'}!`,
        'success'
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao imprimir.'
      showToast(msg, 'error')
    } finally {
      setIsPrinting(false)
    }
  }

  const handlePrintQueuedOnly = async () => {
    if (!queuedLeft) return
    setIsPrinting(true)
    try {
      const strip = createDual80mmCanvas(queuedLeft, null)
      await printDualCanvasesViaWindows([strip])
      setQueuedLeft(null)
      showToast('Etiqueta avulsa enviada para impressão!', 'success')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao imprimir.'
      showToast(msg, 'error')
    } finally {
      setIsPrinting(false)
    }
  }

  const handleImportSpreadsheet = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    try {
      const imported = await parseSpreadsheetToBatchItems(file, store)
      if (imported.length === 0) {
        showToast(
          'Nenhum produto com EAN válido encontrado no arquivo.',
          'error'
        )
        return
      }
      setBatchItems((prev) => [...prev, ...imported])
      setBatchModalOpen(true)
      showToast(
        `${imported.length} ${imported.length === 1 ? 'item importado' : 'itens importados'} da planilha!`,
        'success'
      )
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao ler a planilha.'
      showToast(msg, 'error')
    }
  }

  const handleSignOut = async () => {
    if (!supabase) return
    await supabase.auth.signOut()
    setSettingsModalOpen(false)
    setBatchItems([])
  }

  if (authChecking) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#FAFAFA] text-sm font-bold text-neutral-500">
        Carregando Origami Etiquetas...
      </div>
    )
  }

  if (isSupabaseConfigured && !userEmail) {
    return <LoginScreen />
  }

  return (
    <div className="min-h-dvh bg-[#FAFAFA] pb-10">
      <Header
        store={store}
        onSelectStore={handleSelectStore}
        printerMode={settings.printerMode}
        btConnected={btConnected}
        btConnecting={btConnecting}
        btDeviceName={btDeviceName}
        onToggleBluetooth={handleToggleBluetooth}
        onOpenSettings={() => setSettingsModalOpen(true)}
      />

      {!isSupabaseConfigured && (
        <div className="mx-auto max-w-lg px-3 pt-2.5 lg:max-w-4xl">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">
            Modo offline/local: configure <code className="font-mono font-bold">.env</code> com{' '}
            <code className="font-mono font-bold">VITE_SUPABASE_URL</code> e{' '}
            <code className="font-mono font-bold">VITE_SUPABASE_ANON_KEY</code> para sincronizar com o Supabase.
          </div>
        </div>
      )}

      {batchSyncError && (
        <div className="mx-auto max-w-lg px-3 pt-2.5 lg:max-w-4xl">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
            <span>
              Sem conexão com a fila do ERP agora ({batchSyncError}).
            </span>
            <button
              type="button"
              onClick={() => void reloadPendingBatches(store)}
              className="shrink-0 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700"
            >
              Tentar novamente
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-lg lg:max-w-4xl">
        <BatchBanner
          totalLabels={totalPendingLabels}
          onOpenBatch={() => setBatchModalOpen(true)}
        />

        <div className="px-3 pt-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls,.txt"
            onChange={(e) => {
              void handleImportSpreadsheet(e)
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white text-xs font-bold text-neutral-700 shadow-2xs transition-colors hover:bg-neutral-50 active:scale-[0.99]"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Importar Tabela de Preços (CSV / Excel)
          </button>
        </div>
      </div>

      <main className="mx-auto max-w-lg space-y-3 px-3 pt-3 lg:grid lg:max-w-4xl lg:grid-cols-12 lg:items-start lg:gap-4 lg:space-y-0">
        <div className="space-y-3 lg:col-span-7">
          <BarcodeScanner
            ean={ean}
            onEanChange={setEan}
            onBarcodeDetected={handleLookupEan}
            focusEanSignal={focusEanSignal}
          />

          <LabelForm
            descricao={descricao}
            onDescricaoChange={setDescricao}
            preco={preco}
            onPrecoChange={setPreco}
            isPromo={isPromo}
            onIsPromoChange={setIsPromo}
            copies={copies}
            onCopiesChange={setCopies}
            lastEditStore={lastEditStore}
            lastEditAt={lastEditAt}
            isSearching={isSearching}
            focusPriceSignal={focusPriceSignal}
            onPriceEnter={() => {
              void handlePrintAndSave()
            }}
          />
        </div>

        <div className="lg:sticky lg:top-16 lg:col-span-5">
          <LabelPreview
            ean={ean}
            descricao={descricao}
            preco={preco}
            isPromo={isPromo}
            copies={copies}
            isPrinting={isPrinting}
            printerMode={settings.printerMode}
            queuedLeft={queuedLeft}
            autoPrintOnScan={settings.autoPrintOnScan}
            onToggleAutoPrint={() =>
              handleUpdateSettings({
                ...settings,
                autoPrintOnScan: !settings.autoPrintOnScan,
              })
            }
            onPrintAndSave={(canvas, forceSingle) => {
              void handlePrintAndSave(canvas, forceSingle)
            }}
            onPrintQueuedOnly={() => {
              void handlePrintQueuedOnly()
            }}
            onClearQueue={() => setQueuedLeft(null)}
          />
        </div>
      </main>

      <BatchModal
        open={batchModalOpen}
        items={batchItems}
        defaultIntervalMs={settings.batchIntervalMs}
        feedLines={settings.feedLines}
        printerMode={settings.printerMode}
        btConnected={btConnected}
        onConnectBluetooth={connectBluetooth}
        onClose={() => setBatchModalOpen(false)}
        onItemPrinted={(id) =>
          setBatchItems((prev) => prev.filter((item) => item.id !== id))
        }
        onToast={showToast}
      />

      <SettingsModal
        open={settingsModalOpen}
        settings={settings}
        btConnected={btConnected}
        btDeviceName={btDeviceName}
        userEmail={userEmail}
        onSignOut={() => void handleSignOut()}
        onUpdate={handleUpdateSettings}
        onClose={() => setSettingsModalOpen(false)}
      />

      {/* Toast flutuante */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
          <div
            className={`rounded-2xl px-4 py-2.5 text-xs font-bold shadow-lg ${
              toast.type === 'error'
                ? 'bg-red-600 text-white'
                : toast.type === 'success'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-neutral-900 text-white'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </div>
  )
}

export default App
