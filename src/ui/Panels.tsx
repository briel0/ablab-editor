import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { POLYGON_SIDES_MAX, POLYGON_SIDES_MIN, useStore, WORLD_NAME_MAX } from '../store'
import type { PartShape, SketchMode, Tool, ViewMode } from '../store'
import { PALETTE, PART_LABEL } from '../scene/parts'
import { DND_MODEL, DND_PART } from '../scene/Viewport'
import { addModel, addPart, deleteSelected, duplicateSelected, redo, toggleAlign, toggleGlue, toggleLock, undo } from '../actions'
import { CATEGORIES, MODEL_BY_ID, MODELS, searchModels, searchName } from '../catalog/catalog'
import { ROUND_LEVELS } from '../scene/sketchGeometry'
import { paintOf } from '../paint/paints'
import { downloadBackup, exportWorld, flushSave, importWorld, newWorld } from '../persistence'
import { resetView } from '../scene/cameraViews'
import type { SceneObject, Vec3 } from '../store'
import { CATEGORY_ICONS, Icon, SHAPE_ICONS } from './icons'
import logo from './logo.svg'
import { LANG, LOCALE, setLang, t, tName } from '../i18n'

const num = (n: number, digits = 2) =>
  (Math.abs(n) < 0.005 ? 0 : n).toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits })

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

const TOOLS: { id: Tool; label: string; Icon: () => ReactNode; key: string }[] = [
  { id: 'select', get label() { return t('Selecionar') }, Icon: Icon.Selecionar, key: '1' },
  { id: 'move', get label() { return t('Mover') }, Icon: Icon.Mover, key: '2' },
  { id: 'rotate', get label() { return t('Girar') }, Icon: Icon.Girar, key: '3' },
  { id: 'scale', get label() { return t('Escalar') }, Icon: Icon.Escalar, key: '4' },
  { id: 'sketch', get label() { return t('Desenhar') }, Icon: Icon.Desenhar, key: '5' },
]


/** Construir | Programar: switches the whole screen (see App). */
export function ModeSwitch() {
  const mode = useStore((s) => s.mode)
  const setMode = useStore((s) => s.setMode)
  return (
    <div className="mode-switch" role="tablist">
      <button role="tab" aria-selected={mode === 'build'} className={mode === 'build' ? 'on' : ''} onClick={() => setMode('build')}>
        <span className="emoji" aria-hidden>🧱</span>
        {t('Construir')}
      </button>
      <button role="tab" aria-selected={mode === 'code'} className={mode === 'code' ? 'on' : ''} onClick={() => setMode('code')}>
        <span className="emoji" aria-hidden>🧩</span>
        {t('Programar')}
      </button>
      <button role="tab" aria-selected={mode === 'paint'} className={mode === 'paint' ? 'on' : ''} onClick={() => setMode('paint')}>
        <span className="emoji" aria-hidden>🎨</span>
        {t('Pintar')}
      </button>
    </div>
  )
}

export function Toolbar() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const code = useStore((s) => s.mode !== 'build') // only Desfazer / Refazer
  // While drawing, the buttons step through the sketch; in Programar, through
  // the open actor's blocks (see actions.undo).
  const canUndo = useStore((s) => (s.mode === 'paint' ? s.paintCanUndo : s.mode === 'code' ? s.codeCanUndo : s.tool === 'sketch' ? s.sketchCanUndo : s.past.length > 0))
  const canRedo = useStore((s) => (s.mode === 'paint' ? s.paintCanRedo : s.mode === 'code' ? s.codeCanRedo : s.tool === 'sketch' ? s.sketchCanRedo : s.future.length > 0))
  return (
    <div className="toolbar">
      {!code && TOOLS.map((tl) => (
        <button
          key={tl.id}
          className={tool === tl.id ? 'tool active' : 'tool'}
          title={t('{label} (tecla {key})', { label: tl.label, key: tl.key })}
          onClick={() => setTool(tl.id)}
        >
          <tl.Icon />
          {tl.label}
        </button>
      ))}
      {!code && <span className="sep" />}
      <button className="tool" disabled={!canUndo} title={t('Desfazer (Ctrl+Z)')} onClick={undo}>
        <Icon.Desfazer />
        {t('Desfazer')}
      </button>
      <button className="tool" disabled={!canRedo} title={t('Refazer (Ctrl+Y)')} onClick={redo}>
        <Icon.Refazer />
        {t('Refazer')}
      </button>
    </div>
  )
}

// Cores que a criança cria, lembradas no navegador. Entram na mesma grade
// das cores fixas (uma grade só: duas grades confundiam), antes do "+".
// 12 fixas + 5 dela + "+" = 3 linhas de 6.
const MY_COLORS_KEY = 'ablab3d:minhas-cores'
const MY_COLORS_MAX = 5
const HEX = /^#[0-9a-f]{6}$/i
function readMyColors(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(MY_COLORS_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string' && HEX.test(c) && !PALETTE.includes(c)).slice(0, MY_COLORS_MAX) : []
  } catch {
    return []
  }
}

export function ColorPicker({ color, onPick }: { color: string; onPick: (c: string) => void }) {
  const [colors, setColors] = useState(readMyColors)
  const [preview, setPreview] = useState<string | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  // The picker fires "input" while dragging (only previewed here) and
  // "change" when the kid lets go: only then the color is applied, so one
  // pick = one undo step and one material.
  useEffect(() => {
    const el = picker.current
    if (!el) return
    const onChange = () => {
      const c = el.value.toLowerCase()
      setPreview(null)
      if (!PALETTE.includes(c)) setColors((old) => {
        const next = [c, ...old.filter((o) => o !== c)].slice(0, MY_COLORS_MAX)
        try {
          localStorage.setItem(MY_COLORS_KEY, JSON.stringify(next))
        } catch {
          /* sem armazenamento: só não lembra */
        }
        return next
      })
      onPick(c)
    }
    el.addEventListener('change', onChange)
    return () => el.removeEventListener('change', onChange)
  }, [onPick])
  return (
    <div className="palette">
      {[...PALETTE, ...colors].map((c) => (
        <button
          key={c}
          className={c === color ? 'swatch active' : 'swatch'}
          style={{ background: c }}
          title={c}
          onClick={() => onPick(c)}
        />
      ))}
      <label className="swatch add-color" title={t('Escolher outra cor')} style={preview ? { background: preview } : undefined}>
        {!preview && <span>+</span>}
        <input ref={picker} type="color" defaultValue={color} onInput={(e) => setPreview(e.currentTarget.value)} />
      </label>
    </div>
  )
}

const GRID_STEPS = [0.5, 1, 2, 4]
const fmtStep = (v: number) => v.toLocaleString(LOCALE)
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'shaded', get label() { return t('Normal') } },
  { id: 'edges', get label() { return t('Com arestas') } },
]

const VIEWBAR_KEY = 'ablab3d:viewbar-open'
function readViewBarOpen(): boolean {
  try {
    return localStorage.getItem(VIEWBAR_KEY) !== '0'
  } catch {
    return true
  }
}

// Ajustes do mundo num canto da vista, como no Tinkercad, e não na barra de
// ferramentas. Poucas opções (2 a 5) ficam lado a lado em vez de menu suspenso:
// todas à vista, um clique só. "Sem" desliga a grade (guarda o último passo).
export function ViewBar() {
  const gridOn = useStore((s) => s.gridOn)
  const gridStep = useStore((s) => s.gridStep)
  const setGrid = useStore((s) => s.setGrid)
  const viewMode = useStore((s) => s.viewMode)
  const setViewMode = useStore((s) => s.setViewMode)
  const [open, setOpen] = useState(readViewBarOpen)
  const toggle = (v: boolean) => {
    setOpen(v)
    try {
      localStorage.setItem(VIEWBAR_KEY, v ? '1' : '0')
    } catch {
      /* navegador sem armazenamento: só não lembra */
    }
  }
  if (!open) {
    // Recolhida: um botão só, mas ainda mostrando como está a grade e o visual.
    return (
      <button className="viewbar closed" title={t('Mostrar os ajustes de grade e visual')} onClick={() => toggle(true)}>
        <Icon.Grade />
        {gridOn ? fmtStep(gridStep) : t('Sem')}
        <Icon.Olho />
        {VIEW_MODES.find((m) => m.id === viewMode)?.label}
        <span className="chevron" aria-hidden="true">
          ‹
        </span>
      </button>
    )
  }
  return (
    <div className="viewbar">
      <div className="seg-group" role="radiogroup" aria-label={t('Grade')} title={t('Grade: encaixa os objetos em passos')}>
        <Icon.Grade />
        <span className="seg-label">{t('Grade')}</span>
        <div className="seg">
          <button role="radio" aria-checked={!gridOn} className={!gridOn ? 'on' : ''} onClick={() => setGrid(false)}>
            {t('Sem')}
          </button>
          {GRID_STEPS.map((v) => {
            const on = gridOn && gridStep === v
            return (
              <button key={v} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => setGrid(true, v)}>
                {fmtStep(v)}
              </button>
            )
          })}
        </div>
      </div>
      <div className="seg-group" role="radiogroup" aria-label={t('Visual')} title={t('Jeito de mostrar os objetos (como no Fusion)')}>
        <Icon.Olho />
        <span className="seg-label">{t('Visual')}</span>
        <div className="seg">
          {VIEW_MODES.map((m) => (
            <button
              key={m.id}
              role="radio"
              aria-checked={viewMode === m.id}
              className={viewMode === m.id ? 'on' : ''}
              onClick={() => setViewMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <button className="collapse" title={t('Recolher')} aria-label={t('Recolher os ajustes')} onClick={() => toggle(false)}>
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </button>
    </div>
  )
}

const SHAPES: PartShape[] = ['block', 'sphere', 'cylinder', 'wedge']

export function FileMenu() {
  const input = useRef<HTMLInputElement>(null)
  const empty = useStore((s) => s.order.length === 0)
  const notice = useStore((s) => s.saveNotice)
  return (
    <div className="toolbar file-menu">
      {notice?.kind === 'off' && (
        <span className="save-notice" title={notice.text}>
          <Icon.Aviso /> {t('Não está salvando sozinho')}
        </span>
      )}
      {notice?.kind === 'backup' && (
        <button className="save-notice" title={notice.text} onClick={downloadBackup}>
          <Icon.Aviso /> {t('Baixar cópia do mundo antigo')}
        </button>
      )}
      <button className="tool" title={t('Começar um mundo vazio (Ctrl+Z desfaz)')} disabled={empty} onClick={newWorld}>
        <Icon.Novo />
        {t('Novo')}
      </button>
      <button className="tool" title={t('Abrir um mundo salvo no computador')} onClick={() => input.current?.click()}>
        <Icon.Abrir />
        {t('Abrir')}
      </button>
      <button className="tool" title={t('Baixar o mundo como arquivo')} onClick={openSaveDialog}>
        <Icon.Salvar />
        {t('Salvar')}
      </button>
      <button
        className="tool"
        title={t('Idioma')}
        onClick={() => setLang(LANG === 'pt' ? 'en' : 'pt', flushSave)}
      >
        <span className="emoji" aria-hidden="true">🌐</span>
        {LANG === 'pt' ? 'English' : 'Português'}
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
      <SaveDialog />
    </div>
  )
}

/**
 * "Salvar" pergunta o nome do mundo, que vira o nome do arquivo. Só aqui:
 * com um mundo por navegador, o nome não precisa ficar à vista o tempo todo.
 * Vem preenchido com o último nome, então salvar de novo é só Enter.
 * <dialog> nativo: Esc fecha e o foco fica preso nele, sem biblioteca.
 */
function openSaveDialog() {
  const dialog = document.getElementById(SAVE_DIALOG_ID) as HTMLDialogElement | null
  const input = dialog?.querySelector('input')
  if (!dialog || !input) return
  input.value = useStore.getState().worldName
  dialog.showModal()
  input.select()
}

const SAVE_DIALOG_ID = 'save-dialog'

function SaveDialog() {
  const input = useRef<HTMLInputElement>(null)
  const close = () => (document.getElementById(SAVE_DIALOG_ID) as HTMLDialogElement).close()
  return (
    <dialog
      id={SAVE_DIALOG_ID}
      className="save-dialog"
      aria-labelledby="save-dialog-title"
      // Clique fora da janela (no fundo escuro) cancela.
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <form
        method="dialog"
        onSubmit={() => {
          useStore.getState().setWorldName((input.current?.value ?? '').trim())
          exportWorld()
        }}
      >
        <h2 id="save-dialog-title">{t('Como se chama o seu mundo?')}</h2>
        <input ref={input} aria-label={t('Nome do mundo')} maxLength={WORLD_NAME_MAX} placeholder={t('Meu mundo')} spellCheck={false} />
        <p className="hint">{t('Vira o nome do arquivo baixado.')}</p>
        <div className="save-dialog-buttons">
          <button type="button" onClick={close}>
            {t('Cancelar')}
          </button>
          <button type="submit" className="primary">
            <Icon.Salvar />
            {t('Salvar')}
          </button>
        </div>
      </form>
    </dialog>
  )
}

const SKETCH_MODES: { id: SketchMode; label: string; key: string; Icon: () => ReactNode }[] = [
  { id: 'lines', get label() { return t('Linhas') }, key: 'L', Icon: Icon.Linhas },
  { id: 'rect', get label() { return t('Retângulo') }, key: 'R', Icon: Icon.Retangulo },
  { id: 'circle', get label() { return t('Círculo') }, key: 'C', Icon: Icon.Circulo },
  { id: 'polygon', get label() { return t('Polígono') }, key: 'P', Icon: Icon.Poligono },
]

/**
 * Barra do ✏️ Desenhar, no topo da vista: escolhe o que desenhar (como as
 * ferramentas de esboço do Fusion, que só aparecem dentro do esboço).
 */
export function SketchBar() {
  const active = useStore((s) => s.tool === 'sketch')
  const mode = useStore((s) => s.sketchMode)
  const sides = useStore((s) => s.polygonSides)
  const setMode = useStore((s) => s.setSketchMode)
  const setSides = useStore((s) => s.setPolygonSides)
  const op = useStore((s) => s.sketchOp)
  const setOp = useStore((s) => s.setSketchOp)
  const hasShapes = useStore((s) => s.sketchHasShapes)
  if (!active) return null
  return (
    <div className="sketchbar">
      <div className="seg" role="radiogroup" aria-label={t('O que desenhar')}>
        {SKETCH_MODES.map((m) => (
          <button
            key={m.id}
            role="radio"
            aria-checked={mode === m.id}
            className={mode === m.id ? 'on' : ''}
            title={t('{label} (tecla {key})', { label: m.label, key: m.key })}
            onClick={() => setMode(m.id)}
          >
            <m.Icon />
            {m.label}
          </button>
        ))}
      </div>
      {mode === 'polygon' && (
        <div className="sides" aria-label={t('Lados do polígono')}>
          <button title={t('Menos lados')} disabled={sides <= POLYGON_SIDES_MIN} onClick={() => setSides(useStore.getState().polygonSides - 1)}>
            −
          </button>
          <span>{t('{n} lados', { n: sides })}</span>
          <button title={t('Mais lados')} disabled={sides >= POLYGON_SIDES_MAX} onClick={() => setSides(useStore.getState().polygonSides + 1)}>
            +
          </button>
        </div>
      )}
      <div className="seg" role="radiogroup" aria-label={t('Juntar ou furar')}>
        <button
          role="radio"
          aria-checked={op === 'add'}
          className={op === 'add' ? 'on' : ''}
          title={t('A próxima forma se junta ao desenho')}
          onClick={() => setOp('add')}
        >
          {t('Juntar')}
        </button>
        <button
          role="radio"
          aria-checked={op === 'cut'}
          className={op === 'cut' ? 'on cut' : ''}
          title={t('A próxima forma vira um buraco no desenho')}
          onClick={() => setOp('cut')}
        >
          {t('Furar')}
        </button>
      </div>
      <button
        className="done"
        disabled={!hasShapes}
        title={t('Terminar o desenho e dar altura (Enter)')}
        onClick={() => useStore.setState((s) => ({ sketchDone: s.sketchDone + 1 }))}
      >
        {t('✓ Dar altura')}
      </button>
    </div>
  )
}

/**
 * Volta a câmera para onde ela começa. Só a casinha, como o "home" do
 * Tinkercad (exceção à regra de ícone com texto); o nome aparece ao passar o
 * mouse.
 */
export function HomeViewButton() {
  return (
    <button
      className="home-view"
      title={t('Reposicionar: voltar a câmera para o começo (tecla H)')}
      aria-label={t('Reposicionar a câmera')}
      onClick={resetView}
    >
      <Icon.Inicio />
    </button>
  )
}

const TABS: { id: string; name: string; icon: ReactNode }[] = [
  { id: 'parts', get name() { return t('Formas') }, icon: <Icon.Pecas /> },
  ...CATEGORIES.filter((c) => MODELS.some((m) => m.category === c.id)).map((c) => {
    const CatIcon = CATEGORY_ICONS[c.id]
    return { id: c.id, name: tName(c), icon: CatIcon ? <CatIcon /> : <span className="emoji">{c.icon}</span> }
  }),
]

export function Toolbox() {
  const [tab, setTab] = useState<string>('parts')
  const [query, setQuery] = useState('')
  const searching = query.trim().length > 0
  const models = searching ? searchModels(query) : MODELS.filter((m) => m.category === tab)
  const showParts = searching
    ? SHAPES.filter((s) => searchName(PART_LABEL[s], query))
    : tab === 'parts'
      ? SHAPES
      : []

  return (
    <aside className="panel toolbox">
      <h2>{t('Adicionar ao mundo')}</h2>
      <label className="search">
        <Icon.Buscar />
        <input
          type="search"
          placeholder={t('Buscar (ex.: árvore)')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {/* Abas só com ícone (alvo grande, 4 por linha); o nome da aba aberta vem logo abaixo. */}
      {!searching && (
        <>
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                aria-label={t.name}
                title={t.name}
                className={tab === t.id ? 'active' : ''}
                onClick={() => setTab(t.id)}
              >
                {t.icon}
              </button>
            ))}
          </div>
          <h3 className="tab-name">{TABS.find((t) => t.id === tab)?.name}</h3>
        </>
      )}
      <div className="grid">
        {showParts.map((shape) => (
          <button
            key={shape}
            className="item"
            draggable
            title={t('Clique ou arraste para o mundo')}
            onDragStart={(e) => e.dataTransfer.setData(DND_PART, shape)}
            onClick={() => addPart(shape)}
          >
            <span className="thumb">{SHAPE_ICONS[shape]()}</span>
            {PART_LABEL[shape]}
          </button>
        ))}
        {models.map((m) => (
          <button
            key={m.id}
            className="item"
            draggable
            title={t('Clique ou arraste para o mundo')}
            onDragStart={(e) => e.dataTransfer.setData(DND_MODEL, m.id)}
            onClick={() => addModel(m.id)}
          >
            <img className="thumb-img" src={m.thumb} alt="" loading="lazy" draggable={false} />
            {tName(m)}
          </button>
        ))}
      </div>
      {searching && !models.length && !showParts.length && <p className="hint">{t('Nada encontrado com esse nome.')}</p>}
    </aside>
  )
}

export function Properties() {
  const obj = useStore((s) => (s.selectedId ? s.objects[s.selectedId] : null))
  const update = useStore((s) => s.update)
  const aligning = useStore((s) => s.align !== null)
  const gluing = useStore((s) => s.gluing)
  const piece = useStore((s) => s.piece)
  const pieces = useStore((s) => (obj?.group ? s.order.filter((id) => s.objects[id].group === obj.group).length : 0))
  if (!obj) {
    return (
      <aside className="panel props">
        <h2>{t('Propriedades')}</h2>
        <div className="empty">
          <img src={logo} alt="" width={72} height={72} />
          <p className="hint">{t('Clique em um objeto para ver e mudar as propriedades dele.')}</p>
        </div>
      </aside>
    )
  }
  const whole = !!obj.group && !piece
  const actions = (
    <div className="row">
      <button className={gluing ? 'active' : ''} aria-pressed={gluing} title={t('Juntar peças num conjunto (G)')} onClick={toggleGlue}>
        <Icon.Grudar />
        {gluing ? t('Pronto') : t('Grudar')}
        <kbd>{gluing ? 'Enter' : 'G'}</kbd>
      </button>
      {obj.group && (
        <button title={whole ? t('Separar todas as peças') : t('Tirar só esta peça do conjunto')} onClick={() => useStore.getState().unglue()}>
          <Icon.Soltar />
          {t('Soltar')}
        </button>
      )}
      <button
        className={obj.anchored ? 'locked' : ''}
        aria-pressed={obj.anchored}
        title={obj.anchored ? t('Travado: clique pra deixar mover de novo') : t('Não deixa mover sem querer')}
        onClick={toggleLock}
      >
        <Icon.Cadeado />
        {t('Travar')}
      </button>
      {!whole && (
        <button className={aligning ? 'active' : ''} title={t('Alinhar com outro objeto (L)')} onClick={toggleAlign}>
          <Icon.Regua />
          {aligning ? t('Parar de alinhar') : t('Alinhar')}
          <kbd>L</kbd>
        </button>
      )}
      <button title={t('Duplicar (Ctrl+D)')} onClick={duplicateSelected}>
        <Icon.Duplicar />
        {t('Duplicar')}
        <kbd>Ctrl+D</kbd>
      </button>
      <button className="danger" title={t('Apagar (Delete)')} onClick={deleteSelected}>
        <Icon.Lixeira />
        {t('Apagar')}
        <kbd>Del</kbd>
      </button>
    </div>
  )
  const gluingHint = gluing && <p className="hint">{t('Clique nas peças que você quer grudar. Enter termina.')}</p>
  if (whole) {
    return (
      <aside className="panel props">
        <h2>{t('Propriedades')}</h2>
        <p>
          <b>{t('Conjunto de {n} peças', { n: pieces })}</b>
        </p>
        {gluingHint || <p className="hint">{t('Clique de novo numa peça para mexer só nela.')}</p>}
        {actions}
      </aside>
    )
  }
  return (
    <aside className="panel props">
      <h2>{t('Propriedades')}</h2>
      {obj.group && <p className="hint">{t('Peça de um conjunto.')}</p>}
      {gluingHint}
      <label className="field">
        {t('Nome')}
        <input
          key={obj.id}
          defaultValue={obj.name}
          maxLength={40}
          onBlur={(e) => e.target.value !== obj.name && update(obj.id, { name: e.target.value || obj.name })}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </label>
      <Numbers label={t('Posição')} v={obj.position} step={1} onChange={(position) => update(obj.id, { position })} />
      <Numbers
        label={t('Rotação')}
        unit={t('graus')}
        v={toDeg(obj.rotation)}
        digits={0}
        step={15}
        onChange={(d) => update(obj.id, { rotation: toRad(d) })}
      />
      <Numbers
        label={t('Tamanho')}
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
          {t('Cor')}
          <ColorPicker color={obj.color} onPick={(c) => update(obj.id, { color: c })} />
        </div>
      )}
      {obj.kind === 'part' && obj.shape === 'sketch' && (
        <div className="field">
          {t('Cantos')}
          <div className="seg corners" role="radiogroup" aria-label={t('Cantos')}>
            {ROUND_LEVELS.map((l) => (
              <button
                key={l.value}
                role="radio"
                aria-checked={(obj.round ?? 0) === l.value}
                className={(obj.round ?? 0) === l.value ? 'on' : ''}
                onClick={() => {
                  // The paint was made for this outline (Desfazer brings it back).
                  if ((obj.round ?? 0) === l.value || (paintOf(obj, useStore.getState().paints[obj.id]) && !window.confirm(t('Mudar os cantos apaga a pintura desta peça. Mudar?')))) return
                  update(obj.id, { round: l.value || undefined })
                }}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {actions}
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
  return toast ? (
    <div className="toast" role="status">
      <img src={logo} alt="" width={40} height={40} />
      {toast}
    </div>
  ) : null
}
