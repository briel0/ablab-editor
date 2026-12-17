// Hint (one line per sentence, \n-separated) at the top of the viewport (draw and align tools), written
// straight to the DOM: no React state.
let hintEl: HTMLDivElement | null = null

export function setHintElement(e: HTMLDivElement | null) {
  hintEl = e
}

export function hint(text: string | null) {
  if (!hintEl) return
  hintEl.textContent = text ?? ''
  hintEl.style.display = text ? 'block' : 'none'
}
