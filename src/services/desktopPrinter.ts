const PRINT_IFRAME_ID = 'origami-print-frame'

/**
 * Imprime uma lista de canvases 80mm (cada um contendo 1 ou 2 etiquetas lado a lado)
 * usando o driver de impressão do sistema operacional (ex.: Epson TM-T20 / Elgin i9 no Windows).
 * Dica: no Chrome com a flag `--kiosk-printing`, a impressão é enviada sem abrir diálogo.
 */
export async function printDualCanvasesViaWindows(
  canvases: HTMLCanvasElement[]
): Promise<void> {
  if (canvases.length === 0) return

  const dataUrls = canvases.map((c) => c.toDataURL('image/png'))

  // Reutiliza um único iframe persistente para evitar remoção antes do spooler concluir
  let iframe = document.getElementById(PRINT_IFRAME_ID) as HTMLIFrameElement | null
  if (!iframe) {
    iframe = document.createElement('iframe')
    iframe.id = PRINT_IFRAME_ID
    iframe.style.position = 'fixed'
    iframe.style.left = '-10000px'
    iframe.style.top = '0'
    iframe.style.width = '80mm'
    iframe.style.height = '80mm'
    iframe.style.border = '0'
    iframe.setAttribute('aria-hidden', 'true')
    document.body.appendChild(iframe)
  }

  const doc = iframe.contentDocument || iframe.contentWindow?.document
  if (!doc || !iframe.contentWindow) {
    throw new Error('Não foi possível preparar a impressão no navegador.')
  }

  const imagesHtml = dataUrls
    .map(
      (url) =>
        `<div class="strip"><img src="${url}" alt="Etiqueta" /></div>`
    )
    .join('')

  doc.open()
  doc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Origami Etiquetas</title>
    <style>
      @page {
        margin: 0;
      }
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
      }
      html, body {
        width: 72mm;
        background: #fff;
      }
      .strip {
        width: 72mm;
        margin: 0 0 2mm 0;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .strip:last-child {
        margin-bottom: 0;
      }
      img {
        display: block;
        width: 72mm;
        height: auto;
        image-rendering: pixelated;
      }
    </style>
  </head>
  <body>
    ${imagesHtml}
  </body>
</html>`)
  doc.close()

  const imgs = Array.from(doc.querySelectorAll('img'))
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

  iframe.contentWindow.focus()
  iframe.contentWindow.print()
}
