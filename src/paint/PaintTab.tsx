import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useStore } from '../store'
import { MODEL_BY_ID } from '../catalog/catalog'
import { PALETTE } from '../scene/parts'
import { sceneApi } from '../scene/sceneApi'
import { ColorPicker } from '../ui/Panels'
import { t } from '../i18n'
import { encodePixels, paintOf, workshopHistory } from './paints'
import { MAX_PAINTS } from '../config'
import { openWorkshop, VIEWS } from './workshop'
import type { Options, PaintTool, Workshop } from './workshop'
import './paint.css'

const TOOLS: { id: PaintTool; icon: ReactNode; label: () => string }[] = [
  { id: 'brush', icon: '🖌️', label: () => t('Pincel') },
  { id: 'eraser', icon: '🧽', label: () => t('Borracha') },
  {
    id: 'bucket',
    // Drawn: school PCs on Windows 10 have no bucket emoji.
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2b2d42" strokeWidth="2" strokeLinejoin="round">
        <path d="M11 3 20 12 12 20 3 11Z" fill="#fff" />
        <path d="M4 12h15l-7 7Z" fill="#3da5ff" />
        <path d="M21 16s2 3 2 4a2 2 0 0 1-4 0c0-1 2-4 2-4Z" fill="#3da5ff" stroke="none" />
      </svg>
    ), label: () => t('Balde'),
  },
  { id: 'picker', icon: '💧', label: () => t('Conta-gotas') },
]

const VIEW_LABELS: Record<keyof typeof VIEWS, () => string> = {
  front: () => t('Frente'), back: () => t('Trás'), left: () => t('Esquerda'), right: () => t('Direita'),
  top: () => t('Cima'), bottom: () => t('Baixo'),
}

// Kept while the page is open, so switching tabs doesn't reset the brush.
let kept: Options = { tool: 'brush', color: PALETTE[3], size: 10, mirror: false }

// The Pintar tab: tools on the left, the workshop over the world, and the
// painted objects on the right.
export default function PaintTab() {
  const obj = useStore((s) => (s.selectedId ? s.objects[s.selectedId] : null))
  const hasPaint = useStore((s) => !!paintOf(s.objects[s.selectedId ?? ''], s.paints[s.selectedId ?? '']))
  const [options, setOptions] = useState(kept)
  const latest = useRef(options)
  useEffect(() => {
    latest.current = kept = options
  }, [options])
  const workshop = useRef<Workshop | null>(null)
  const holder = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!obj || !holder.current) return
    let alive = true
    let opened: Workshop | null = null
    openWorkshop(holder.current, obj, useStore.getState().paints[obj.id], () => latest.current, {
      mayPaint: () => {
        const s = useStore.getState()
        // Paints of the other objects; this one is about to get its own.
        const others = new Set(
          s.order.filter((id) => id !== obj.id).map((id) => paintOf(s.objects[id], s.paints[id])).filter(Boolean),
        )
        if (others.size < MAX_PAINTS) return true
        s.showToast(t('Seu mundo já tem {n} peças pintadas! Apague algumas para pintar mais.', { n: MAX_PAINTS }))
        return false
      },
      onChange: (paint) => {
        if (useStore.getState().paints[obj.id] !== paint) useStore.getState().setPaint(obj.id, paint)
        // Compressed now, so it is ready when the autosave (or Salvar) asks.
        const revision = ++paint.revision
        void encodePixels(paint.pixels).then((data) => {
          if (revision !== paint.revision) return
          paint.data = data
          useStore.setState((s) => ({ paintRev: s.paintRev + 1 }))
        })
      },
      onHistory: (paintCanUndo, paintCanRedo) => useStore.setState({ paintCanUndo, paintCanRedo }),
      // The picked color goes to the brush (or stays on the bucket).
      onPick: (color) => setOptions((o) => ({ ...o, color, tool: 'brush' })),
    }, () => alive)
      .then((w) => {
        if (w) workshop.current = workshopHistory.current = opened = w
      })
      // Never an empty workshop without a word.
      .catch((error) => {
        console.error(error)
        useStore.getState().showToast(t('Não deu pra abrir essa peça pra pintar. Tente de novo.'))
      })
    return () => {
      alive = false
      opened?.close()
      workshop.current = workshopHistory.current = null
      useStore.setState({ paintCanUndo: false, paintCanRedo: false })
      sceneApi.invalidate() // the world shows the new paint
    }
  }, [obj])

  useEffect(() => workshop.current?.setMirror(options.mirror), [options.mirror])

  const set = (patch: Partial<Options>) => setOptions((o) => ({ ...o, ...patch }))
  const pickColor = useRef((color: string) =>
    setOptions((o) => ({ ...o, color, tool: o.tool === 'bucket' ? 'bucket' : 'brush' }))).current

  return (
    <>
      <aside className="panel toolbox paint-tools">
        <div className="paint-buttons">
          {TOOLS.map((tool) => (
            <button key={tool.id} className={options.tool === tool.id ? 'on' : ''} aria-pressed={options.tool === tool.id} onClick={() => set({ tool: tool.id })}>
              <span aria-hidden>{tool.icon}</span>
              {tool.label()}
            </button>
          ))}
        </div>
        <label className="paint-size">
          {t('Tamanho do pincel')}
          <input type="range" min="2" max="40" value={options.size} onChange={(e) => set({ size: Number(e.target.value) })} />
        </label>
        <button className={options.mirror ? 'paint-wide on' : 'paint-wide'} aria-pressed={options.mirror} onClick={() => set({ mirror: !options.mirror })}>
          🦋 {t('Espelho')}
        </button>
        <div className="paint-current">
          {t('Cor')}
          <span style={{ background: options.color }} />
        </div>
        <ColorPicker color={options.color} onPick={pickColor} />
        <button className="paint-wide" disabled={!hasPaint} onClick={() => workshop.current?.clear()}>
          {t('Apagar a pintura')}
        </button>
      </aside>
      {obj ? (
        <div className="paint-stage">
          <div className="paint-canvas" ref={holder} />
          <button className="paint-back" onClick={() => useStore.getState().select(null)}>← {t('Escolher outra peça')}</button>
          <div className="paint-views">
            {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((name) => (
              <button key={name} onClick={() => workshop.current?.view(name)}>{VIEW_LABELS[name]()}</button>
            ))}
          </div>
          <p className="paint-hint">{t('Pinte com o botão esquerdo. Gire com o direito ou arrastando no fundo.')}</p>
        </div>
      ) : (
        <p className="paint-pick">🎨 {t('Clique numa peça pra pintar')}</p>
      )}
      <PaintedList selectedId={obj?.id} />
    </>
  )
}

function PaintedList({ selectedId }: { selectedId?: string }) {
  const paints = useStore((s) => s.paints)
  const objects = useStore((s) => s.objects)
  const order = useStore((s) => s.order)
  const list = order.filter((id) => paintOf(objects[id], paints[id])).map((id) => objects[id])
  return (
    <aside className="panel props">
      <h2>{t('Peças pintadas')}</h2>
      {!list.length && <p className="hint">{t('Nenhuma ainda.')}</p>}
      <div className="painted-grid">
        {list.map((o) => {
          const thumb = o.kind === 'model' ? MODEL_BY_ID.get(o.modelId ?? '')?.thumb : null
          return (
            <button key={o.id} className={o.id === selectedId ? 'on' : ''} title={o.name} onClick={() => useStore.getState().select(o.id)}>
              {thumb ? <img src={thumb} alt="" width={48} height={48} /> : <span style={{ background: o.color }} />}
              {o.name}
            </button>
          )
        })}
      </div>
    </aside>
  )
}
