import type { Pet } from '../layout'

// The ears and face on a hat block: our own drawings, small like Scratch's cat
// blocks, in the hat's units (0..96 wide, its top at y -16). Still until the
// mouse is over the block (eyes) or over one ear (that ear), so nothing redraws
// by itself (weak PCs). Each ear has its own invisible hover area (pet-hit),
// which stays put while the ear moves.

function Eyes() {
  return (
    <>
      <circle className="pet-eye" cx={39} cy={-5} r={2.2} />
      <circle className="pet-eye" cx={57} cy={-5} r={2.2} />
    </>
  )
}

export default function PetFace({ pet }: { pet: Pet }) {
  if (pet === 'cat')
    return (
      <g className="pet pet-cat">
        {/* Open at the base: no outline where the ear meets the head.
            The twitch (code.css) moves the tip and keeps these base points. */}
        <g className="pet-side">
          <rect className="pet-hit" x={8} y={-28} width={24} height={22} />
          <g className="pet-ear left">
            <path className="pet-skin" d="M13,-8.5 L15.5,-23 Q16.5,-26 19.5,-24 L31,-14.5" />
            <path className="pet-pink pet-inner" d="M17,-13 L18,-21 L25,-15.5 Z" />
          </g>
        </g>
        <g className="pet-side">
          <rect className="pet-hit" x={64} y={-28} width={24} height={22} />
          <g className="pet-ear right">
            <path className="pet-skin" d="M83,-8.5 L80.5,-23 Q79.5,-26 76.5,-24 L65,-14.5" />
            <path className="pet-pink pet-inner" d="M79,-13 L78,-21 L71,-15.5 Z" />
          </g>
        </g>
        <Eyes />
        <path className="pet-pink" d="M45.8,-0.5 h4.4 l-2.2,2.6 z" />
        <path className="pet-line" d="M48,2 q-1,3 -4.5,2.2 M48,2 q1,3 4.5,2.2" />
        <path className="pet-line soft" d="M31,-1 L21,-2.5 M31,2.5 L22,4 M65,-1 L75,-2.5 M65,2.5 L74,4" />
      </g>
    )
  return (
    <g className="pet pet-dog">
      <Eyes />
      <ellipse cx={48} cy={0} rx={3.6} ry={2.6} />
      <path className="pet-pink" d="M46,5 v1.5 a2,2 0 0,0 4,0 v-1.5 z" />
      <path className="pet-line" d="M48,2 v2.5 M43.5,4 q2.2,2.6 4.5,0.5 q2.2,2.1 4.5,-0.5" />
      <g className="pet-side">
        <rect className="pet-hit" x={5} y={-21} width={26} height={28} />
        <path className="pet-ear left pet-flap" d="M30,-15 C20,-21 9,-13 7,-2 C6,6 15,7 18,0 C20,-7 24,-12 30,-15 Z" />
      </g>
      <g className="pet-side">
        <rect className="pet-hit" x={65} y={-21} width={26} height={28} />
        <path className="pet-ear right pet-flap" d="M66,-15 C76,-21 87,-13 89,-2 C90,6 81,7 78,0 C76,-7 72,-12 66,-15 Z" />
      </g>
    </g>
  )
}
