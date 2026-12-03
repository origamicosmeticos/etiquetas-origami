const PRINT_ROOT_ID = 'origami-print-root'

/**
 * Imprime uma lista de canvases 80mm (cada um contendo 1 ou 2 etiquetas lado a lado)
 * usando `@media print` na janela principal para máxima compatibilidade com drivers
 * Windows (ex.: Epson TM-T20 / Elgin i9).
 */
export async function printDualCanvasesViaWindows(
  canvases: HTMLCanvasElement[]
): Promise<void> {
  if (canvases.length === 0) return

  let printRoot = document.getElementById(PRINT_ROOT_ID)
  if (!printRoot) {
    printRoot = document.createElement('div')
    printRoot.id = PRINT_ROOT_ID
    document.body.appendChild(printRoot)
  }

  printRoot.innerHTML = ''

  const imgs: HTMLImageElement[] = []
  for (const canvas of canvases) {
    const strip = document.createElement('div')
    strip.className = 'origami-strip'

    const img = document.createElement('img')
    img.src = canvas.toDataURL('image/png')
    img.alt = 'Etiqueta'
    strip.appendChild(img)
    printRoot.appendChild(strip)
    imgs.push(img)
  }

  await Promise.all(
    imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.onload = () => resolve()
            img.onerror = () => resolve()
          })
    )
  )

  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })

  window.print()
}
