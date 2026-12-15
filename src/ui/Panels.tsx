import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import type { PartShape, Tool, ViewMode } from '../store'
import { PALETTE, PART_LABEL } from '../scene/parts'
import { DND_MODEL, DND_PART } from '../scene/Viewport'
import { addModel, addPart, deleteSelected, duplicateSelected, toggleAlign } from '../actions'
import { CATEGORIES, MODEL_BY_ID, MODELS, searchModels } from '../catalog/catalog'
import { downloadBackup, exportWorld, importWorld, newWorld } from '../persistence'
import type { SceneObject, Vec3 } from '../store'

const num = (n: number, digits = 2) =>
  (Math.abs(n) < 0.005 ? 0 : n).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })

const AX = ['x', 'y', 'z'] as const

const parseNum = (t: string) => Number(t.trim().replace(',', '.'))

// One number box: type and press Enter (or leave the box) to apply; Esc
// cancels; arrow keys nudge by `step`. Accepts "1,5" and "1.5".
function NumberField({
  value, digits, step, min, onCommit, axis,
}: { value: number; digits: number; step: number; min?: number; onCommit: (v: number) => void; axis: string }) {
  const shown = num(value, digits)
  const commit = (el: HTMLInputElement) => {
    let v = parseNum(el.value)
    if (!Number.isFinite(v)) return void (el.value = shown)
    if (min !== undefined) v = Math.max(min, v)
    if (num(v, digits) !== shown) onCommit(v)
    else el.value = shown
  }
  return (
    <label className="num">
      <span className={`ax ax-${axis}`}>{axis.toUpperCase()}</span>
      <input
        key={shown}
        defaultValue={shown}
        inputMode="decimal"
        onFocus={(e) => e.target.select()}
        onBlur={(e) => commit(e.target)}
        onKeyDown={(e) => {
          const el = e.target as HTMLInputElement
          if (e.key === 'Enter') el.blur()
          else if (e.key === 'Escape') {
            el.value = shown
            el.blur()
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const cur = parseNum(el.value)
            el.value = num((Number.isFinite(cur) ? cur : value) + (e.key === 'ArrowUp' ? step : -step), digits)
          }
        }}
      />
    </label>
  )
}

function Numbers({
  label, v, unit = '', digits = 2, step = 1, min, onChange,
}: { label: string; v: Vec3; unit?: string; digits?: number; step?: number; min?: number; onChange: (v: Vec3) => void }) {
  return (
    <div className="field">
      <span>
        {label}
        {unit && <span className="unit"> ({unit})</span>}
      </span>
      <div className="xyz">
        {AX.map((a, i) => (
          <NumberField
            key={a}
            axis={a}
            value={v[i]}
            digits={digits}
            step={step}
            min={min}
            onCommit={(n) => {
              const next = [...v] as Vec3
              next[i] = n
              onChange(next)
            }}
          />
        ))}
      </div>
    </div>
  )
}
function sizeOf(o: SceneObject): Vec3 {
  const base = baseOf(o)
  return [base[0] * o.scale[0], base[1] * o.scale[1], base[2] * o.scale[2]]
}
const toDeg = (v: Vec3): Vec3 => v.map((r) => (r * 180) / Math.PI) as Vec3
const toRad = (v: Vec3): Vec3 => v.map((d) => (d * Math.PI) / 180) as Vec3
function baseOf(o: SceneObject): Vec3 {
  return o.kind === 'model' ? (MODEL_BY_ID.get(o.modelId ?? '')?.size ?? [1, 1, 1]) : [1, 1, 1]
}

const TOOLS: { id: Tool; label: string; icon: string; key: string }[] = [
  { id: 'select', label: 'Selecionar', icon: '🖱️', key: '1' },
  { id: 'move', label: 'Mover', icon: '✥', key: '2' },
  { id: 'rotate', label: 'Girar', icon: '⟳', key: '3' },
  { id: 'scale', label: 'Escalar', icon: '⤢', key: '4' },
  { id: 'sketch', label: 'Desenhar', icon: '✏️', key: '5' },
]

export function Toolbar() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const gridOn = useStore((s) => s.gridOn)
  const gridStep = useStore((s) => s.gridStep)
  const setGrid = useStore((s) => s.setGrid)
  const viewMode = useStore((s) => s.viewMode)
  const setViewMode = useStore((s) => s.setViewMode)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  return (
    <div className="toolbar">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          className={tool === t.id ? 'active' : ''}
          title={`${t.label} (${t.key})`}
          onClick={() => setTool(t.id)}
        >
          <span className="icon">{t.icon}</span> {t.label}
        </button>
      ))}
      <span className="sep" />
      <label className="grid-toggle" title="Grade: encaixa os objetos em passos">
        <input type="checkbox" checked={gridOn} onChange={(e) => setGrid(e.target.checked)} /> Grade
      </label>
      <select value={gridStep} disabled={!gridOn} onChange={(e) => setGrid(true, Number(e.target.value))}>
        {[0.5, 1, 2, 4].map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
      <span className="sep" />
      <label className="grid-toggle" title="Jeito de mostrar os objetos (como no Fusion)">
        👁️ Visual
        <select value={viewMode} onChange={(e) => setViewMode(e.target.value as ViewMode)}>
          <option value="shaded">Normal</option>
          <option value="edges">Com arestas</option>
        </select>
      </label>
      <span className="sep" />
      <button disabled={!canUndo} title="Desfazer (Ctrl+Z)" onClick={() => useStore.getState().undo()}>
        ↶
      </button>
      <button disabled={!canRedo} title="Refazer (Ctrl+Y)" onClick={() => useStore.getState().redo()}>
        ↷
      </button>
    </div>
  )
}

const SHAPES: PartShape[] = ['block', 'sphere', 'cylinder', 'wedge']
const SHAPE_ICON: Record<PartShape, string> = { block: '🟫', sphere: '⚪', cylinder: '🛢️', wedge: '📐' }

export function FileMenu() {
  const input = useRef<HTMLInputElement>(null)
  const empty = useStore((s) => s.order.length === 0)
  const notice = useStore((s) => s.saveNotice)
  return (
    <div className="toolbar file-menu">
      {notice?.kind === 'off' && (
        <span className="save-notice" title={notice.text}>
          ⚠️ Não está salvando sozinho
        </span>
      )}
      {notice?.kind === 'backup' && (
        <button className="save-notice" title={notice.text} onClick={downloadBackup}>
          ⚠️ Baixar cópia do mundo antigo
        </button>
      )}
      <button title="Começar um mundo vazio (Ctrl+Z desfaz)" disabled={empty} onClick={newWorld}>
        📄 Novo
      </button>
      <button title="Abrir um mundo salvo no computador" onClick={() => input.current?.click()}>
        📂 Abrir
      </button>
      <button title="Baixar o mundo como arquivo" onClick={exportWorld}>
        💾 Salvar
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) importWorld(f)
          e.target.value = ''
        }}
      />
    </div>
  )
}

export function Toolbox() {
  const [tab, setTab] = useState<string>('parts')
  const [query, setQuery] = useState('')
  const searching = query.trim().length > 0
  const models = searching ? searchModels(query) : MODELS.filter((m) => m.category === tab)
  const showParts = searching
    ? SHAPES.filter((s) => PART_LABEL[s].toLowerCase().includes(query.trim().toLowerCase()))
    : tab === 'parts'
      ? SHAPES
      : []

  return (
    <aside className="panel toolbox">
      <h2>Caixa de ferramentas</h2>
      <input
        className="search"
        type="search"
        placeholder="🔍 Buscar (ex.: árvore)"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!searching && (
        <div className="tabs">
          <button className={tab === 'parts' ? 'active' : ''} onClick={() => setTab('parts')}>
            🧱 Parts
          </button>
          {CATEGORIES.filter((c) => MODELS.some((m) => m.category === c.id)).map((c) => (
            <button key={c.id} className={tab === c.id ? 'active' : ''} onClick={() => setTab(c.id)}>
              {c.icon} {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="grid">
        {showParts.map((shape) => (
          <button
            key={shape}
            className="item"
            draggable
            title="Clique ou arraste para o mundo"
            onDragStart={(e) => e.dataTransfer.setData(DND_PART, shape)}
            onClick={() => addPart(shape)}
          >
            <span className="thumb">{SHAPE_ICON[shape]}</span>
            {PART_LABEL[shape]}
          </button>
        ))}
        {models.map((m) => (
          <button
            key={m.id}
            className="item"
            draggable
            title="Clique ou arraste para o mundo"
            onDragStart={(e) => e.dataTransfer.setData(DND_MODEL, m.id)}
            onClick={() => addModel(m.id)}
          >
            <img className="thumb-img" src={m.thumb} alt="" loading="lazy" draggable={false} />
            {m.name}
          </button>
        ))}
      </div>
      {searching && !models.length && !showParts.length && <p className="hint">Nada encontrado com esse nome.</p>}
    </aside>
  )
}

export function Properties() {
  const obj = useStore((s) => (s.selectedId ? s.objects[s.selectedId] : null))
  const update = useStore((s) => s.update)
  const aligning = useStore((s) => s.align !== null)
  if (!obj) {
    return (
      <aside className="panel props">
        <h2>Propriedades</h2>
        <p className="hint">Clique em um objeto para ver e mudar as propriedades dele.</p>
      </aside>
    )
  }
  return (
    <aside className="panel props">
      <h2>Propriedades</h2>
      <label className="field">
        Nome
        <input
          key={obj.id}
          defaultValue={obj.name}
          maxLength={40}
          onBlur={(e) => e.target.value !== obj.name && update(obj.id, { name: e.target.value || obj.name })}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </label>
      <Numbers label="Posição" v={obj.position} step={1} onChange={(position) => update(obj.id, { position })} />
      <Numbers
        label="Rotação"
        unit="graus"
        v={toDeg(obj.rotation)}
        digits={0}
        step={15}
        onChange={(d) => update(obj.id, { rotation: toRad(d) })}
      />
      <Numbers
        label="Tamanho"
        v={sizeOf(obj)}
        step={1}
        min={0.05}
        onChange={(size) => {
          const b = baseOf(obj)
          update(obj.id, { scale: [size[0] / b[0], size[1] / b[1], size[2] / b[2]] })
        }}
      />
      {obj.kind === 'part' && (
        <div className="field">
          Cor
          <div className="palette">
            {PALETTE.map((c) => (
              <button
                key={c}
                className={c === obj.color ? 'swatch active' : 'swatch'}
                style={{ background: c }}
                title={c}
                onClick={() => update(obj.id, { color: c })}
              />
            ))}
          </div>
        </div>
      )}
      <label className="field check">
        <input type="checkbox" checked={obj.anchored} onChange={(e) => update(obj.id, { anchored: e.target.checked })} />
        🔒 Travar (não deixa mover sem querer)
      </label>
      <div className="row">
        <button className={aligning ? 'active' : ''} title="Alinhar com outro objeto (L)" onClick={toggleAlign}>
          📏 {aligning ? 'Parar de alinhar' : 'Alinhar (L)'}
        </button>
        <button onClick={duplicateSelected}>Duplicar (Ctrl+D)</button>
        <button className="danger" onClick={deleteSelected}>
          Apagar (Del)
        </button>
      </div>
    </aside>
  )
}

export function Toast() {
  const toast = useStore((s) => s.toast)
  const showToast = useStore((s) => s.showToast)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => showToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast, showToast])
  return toast ? <div className="toast">{toast}</div> : null
}
