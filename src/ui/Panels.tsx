import { useEffect, useRef } from 'react'
import { useStore } from '../store'
import type { PartShape, Tool } from '../store'
import { PALETTE, PART_LABEL } from '../scene/parts'
import { DND_PART } from '../scene/Viewport'
import { addPart, deleteSelected, duplicateSelected } from '../actions'
import { exportWorld, importWorld, newWorld } from '../persistence'
import type { Vec3 } from '../store'

const num = (n: number, digits = 2) =>
  (Math.abs(n) < 0.005 ? 0 : n).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })

function Numbers({ label, v, unit = '', digits = 2 }: { label: string; v: Vec3; unit?: string; digits?: number }) {
  return (
    <div className="field">
      {label}
      <div className="xyz">
        {(['x', 'y', 'z'] as const).map((a, i) => (
          <span key={a}>
            <span className={`ax ax-${a}`}>{a.toUpperCase()}</span> {num(v[i], digits)}
            {unit}
          </span>
        ))}
      </div>
    </div>
  )
}
const toDeg = (v: Vec3): Vec3 => v.map((r) => (r * 180) / Math.PI) as Vec3

const TOOLS: { id: Tool; label: string; icon: string; key: string }[] = [
  { id: 'select', label: 'Selecionar', icon: '🖱️', key: '1' },
  { id: 'move', label: 'Mover', icon: '✥', key: '2' },
  { id: 'rotate', label: 'Girar', icon: '⟳', key: '3' },
  { id: 'scale', label: 'Escalar', icon: '⤢', key: '4' },
]

export function Toolbar() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const gridOn = useStore((s) => s.gridOn)
  const gridStep = useStore((s) => s.gridStep)
  const setGrid = useStore((s) => s.setGrid)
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
  return (
    <div className="toolbar file-menu">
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
  return (
    <aside className="panel toolbox">
      <h2>Caixa de ferramentas</h2>
      <h3>Parts</h3>
      <div className="grid">
        {SHAPES.map((shape) => (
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
      </div>
      <p className="hint">Modelos prontos chegam em breve!</p>
    </aside>
  )
}

export function Properties() {
  const obj = useStore((s) => (s.selectedId ? s.objects[s.selectedId] : null))
  const update = useStore((s) => s.update)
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
      <Numbers label="Posição" v={obj.position} />
      <Numbers label="Rotação" v={toDeg(obj.rotation)} unit="°" digits={0} />
      {obj.kind === 'part' && <Numbers label="Tamanho" v={obj.scale} />}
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
