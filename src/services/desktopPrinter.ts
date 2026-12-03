/**
 * Imprime uma lista de canvases 80mm (cada um contendo 1 ou 2 etiquetas lado a lado)
 * usando o driver de impressão do sistema operacional (ex.: Elgin i9 USB no Windows).
 * Dica: no Chrome com a flag `--kiosk-printing`, a impressão é enviada sem abrir diálogo.
 */
export async function printDualCanvasesViaWindows(
  canvases: HTMLCanvasElement[]
): Promise<void> {
  if (canvases.length === 0) return

  const dataUrls = canvases.map((c) => c.toDataURL('image/png'))

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.setAttribute('aria-hidden', 'true')
  document.body.appendChild(iframe)

  const doc = iframe.contentDocument || iframe.contentWindow?.document
  if (!doc || !iframe.contentWindow) {
    iframe.remove()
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
        size: 80mm auto;
        margin: 0;
      }
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
      }
      html, body {
        width: 80mm;
        background: #fff;
      }
      .strip {
        width: 72mm;
        margin: 0 auto 2mm auto;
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

  // Aguarda todas as imagens carregarem no iframe antes de imprimir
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

  iframe.contentWindow.focus()
  iframe.contentWindow.print()

  window.setTimeout(() => {
    iframe.remove()
  }, 1500)
}
