import { useEffect, useRef, useState } from 'react'
import { t } from '../../i18n'

// The color field's popup, like Scratch 3: Color, Saturation and Brightness
// (0 to 100) and an eyedropper.

type Hsv = [number, number, number]

function toHex([h, s, v]: Hsv): string {
  const channel = (n: number) => {
    const k = (n + (h * 6) / 100) % 6
    const c = (v / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1)))
    return Math.round(c * 255).toString(16).padStart(2, '0')
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`
}

function toHsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [Math.round((h / 6) * 100), max ? Math.round((d / max) * 100) : 0, Math.round(max * 100)]
}

/** The browser's screen eyedropper (Chrome, Edge, ChromeOS). Not in TypeScript's DOM types yet. */
const EyeDropper = (window as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper

export default function ColorPicker({ value, onChange, onClose }: { value: string; onChange: (hex: string) => void; onClose: () => void }) {
  // Kept here: from a gray or black hex the hue and saturation can't be read back.
  const [hsv, setHsv] = useState(() => toHsv(value))
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('pointerdown', outside, true)
    return () => window.removeEventListener('pointerdown', outside, true)
  }, [onClose])

  const change = (next: Hsv) => {
    setHsv(next)
    onChange(toHex(next))
  }
  const [h, s, v] = hsv
  const sliders = [
    { name: t('Cor'), colors: [0, 17, 33, 50, 67, 83, 100].map((x) => toHex([x, s, v])) },
    { name: t('Saturação'), colors: [toHex([h, 0, v]), toHex([h, 100, v])] },
    { name: t('Brilho'), colors: ['#000000', toHex([h, s, 100])] },
  ]

  return (
    <div
      ref={box}
      className="block-menu color-picker"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') onClose()
      }}
    >
      {sliders.map((sl, i) => (
        <label key={sl.name}>
          <span>
            <b>{sl.name}</b> {hsv[i]}
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={hsv[i]}
            style={{ background: `linear-gradient(to right, ${sl.colors.join()})` }}
            onChange={(e) => change(hsv.map((old, j) => (j === i ? Number(e.target.value) : old)) as Hsv)}
          />
        </label>
      ))}
      {EyeDropper && (
        <button
          title={t('Conta-gotas')}
          aria-label={t('Conta-gotas')}
          onClick={() =>
            new EyeDropper().open().then(
              (picked) => change(toHsv(picked.sRGBHex)),
              () => {}, // Esc: nothing picked
            )
          }
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M14 6 L18 10 M12 8 L4 16 L3 21 L8 20 L16 12 M13 5 L15 3 Q17 1.5 19 3 L21 5 Q22.500 7 21 9 L19 11" />
          </svg>
        </button>
      )}
    </div>
  )
}
