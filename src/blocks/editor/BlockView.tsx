import { memo } from 'react'
import type { BlockBox, Piece } from '../layout'
import PetFace from './PetFace'

// Draws laid-out blocks as SVG. Boxes carry absolute positions inside their
// script, so the blocks in a C mouth are drawn as siblings, not nested.

export const GHOST = 'ghost'

function Flag() {
  return (
    <g transform="translate(0,-12)">
      <path d="M4 2 V23" className="blk-pole" stroke="#45993d" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M5 3 c5 -3 9 3 15 0 v11 c-6 3 -10 -3 -15 0 z" fill="#4cbf56" stroke="#45993d" strokeWidth="1.5" strokeLinejoin="round" />
    </g>
  )
}

// Colors come from CSS (code.css): `blk-<category>` sets them, per theme.
function PieceView({ p, y }: { p: Piece; y: number }) {
  switch (p.kind) {
    case 'label':
      return (
        <text className="blk-text" x={p.x} y={y}>
          {p.text}
        </text>
      )
    case 'flag':
      return (
        <g transform={`translate(${p.x},${y})`}>
          <Flag />
        </g>
      )
    case 'cond':
      return p.box ? (
        <g transform={`translate(${p.x},${y - p.box.h / 2})`}>
          <BlockShape box={p.box} cond />
        </g>
      ) : (
        <path className="blk-slot" d={`m ${p.x + 16},${y - 16} h 16 l 16,16 l -16,16 h -16 l -16,-16 z`} />
      )
    case 'field': {
      const top = y - 16
      if (p.field === 'color')
        return (
          <g data-field={p.arg}>
            <rect x={p.x} y={top} width={p.w} height={32} rx={16} className="blk-swatch" fill={String(p.value)} strokeWidth={2} />
          </g>
        )
      if (p.field === 'menu')
        return (
          <g data-field={p.arg} className="blk-field">
            <rect x={p.x} y={top} width={p.w} height={32} rx={16} className={p.bad ? 'blk-slot bad' : 'blk-slot'} />
            <text className="blk-text" x={p.x + 12} y={y}>
              {p.text}
            </text>
            <text className="blk-text blk-arrow" x={p.x + p.w - 20} y={y}>
              ▾
            </text>
          </g>
        )
      return (
        <g data-field={p.arg} className="blk-field">
          <rect x={p.x} y={top} width={p.w} height={32} rx={16} className="blk-box" />
          <text className="blk-text blk-input" x={p.x + p.w / 2} y={y} textAnchor="middle">
            {p.text}
          </text>
        </g>
      )
    }
  }
}

/** One block (not the ones in its mouths). `cond`: drawn inside a hexagon slot. */
export const BlockShape = memo(function BlockShape({ box, cond }: { box: BlockBox; cond?: boolean }) {
  const ghost = box.block.id === GHOST
  const loop = box.block.op === 'repeat' || box.block.op === 'forever'
  return (
    <g
      className={ghost ? 'blk ghost' : `blk blk-${box.cat}`}
      data-block={box.block.id}
      data-cond={cond ? '1' : undefined}
      transform={cond ? undefined : `translate(${box.x},${box.y})`}
    >
      <path d={box.path} className="blk-shape" />
      {!ghost && box.pet && <PetFace pet={box.pet} />}
      {!ghost &&
        box.rows.map((r, i) => (
          <g key={i}>
            {r.pieces.map((p, j) => (
              <PieceView key={j} p={p} y={r.y} />
            ))}
          </g>
        ))}
      {!ghost && loop && (
        <text className="blk-text" x={box.w - 22} y={box.h - 15}>
          ↻
        </text>
      )}
    </g>
  )
})

/** A list of boxes, with everything inside their mouths. */
export function StackView({ boxes }: { boxes: BlockBox[] }) {
  return (
    <>
      {boxes.map((b) => (
        <g key={b.block.id}>
          <BlockShape box={b} />
          {b.mouths.map((m, i) => (
            <StackView key={i} boxes={m.boxes} />
          ))}
        </g>
      ))}
    </>
  )
}
