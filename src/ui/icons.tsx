import type { ReactNode } from 'react'

// Ícones do editor no mesmo traço do site AbLab (../ablab/src/art/icones.tsx):
// contorno TINTA grosso, cores chapadas, cantos redondos. Versão "de ferramenta"
// para 9–12 anos: nenhum ícone tem rosto. Concretos (lápis, pasta, lixeira),
// nunca símbolos abstratos; sempre aparecem junto de um texto (exceção: a
// casinha do Reposicionar, como o "home" do Tinkercad).
// Formato: viewBox 0 0 100 100, legível a 24 px. SVG embutido: zero requisições.

const TINTA = '#2b2d42'
const AZUL = '#3da5ff'
const AMARELO = '#ffc53d'
const LARANJA = '#f76b15'
const VERDE = '#30a46c'
const ROXO = '#8e4ec6'
const VERMELHO = '#e5484d'

// `dx`/`dy` empurram o desenho para o centro do quadro: medido com getBBox,
// cada ícone fica com o centro do traço a no máximo ~1 unidade de (50, 50).
function Svg({ children, dx = 0, dy = 0 }: { children: ReactNode; dx?: number; dy?: number }) {
  return (
    <svg className="ico" viewBox="0 0 100 100" aria-hidden="true">
      <g
        stroke={TINTA}
        strokeWidth={7}
        strokeLinejoin="round"
        strokeLinecap="round"
        transform={dx || dy ? `translate(${dx} ${dy})` : undefined}
      >
        {children}
      </g>
    </svg>
  )
}

// ---------- Ferramentas ----------

const Selecionar = () => (
  <Svg dx={-4}>
    <path d="M28 8 V80 L44 64 L56 90 L70 84 L58 58 L80 58 Z" fill="#fff" />
  </Svg>
)

const Mover = () => (
  <Svg>
    <path
      d="M50 6 L68 24 H57 V43 H76 V32 L94 50 L76 68 V57 H57 V76 H68 L50 94 L32 76 H43 V57 H24 V68 L6 50 L24 32 V43 H43 V24 H32 Z"
      fill={AZUL}
    />
  </Svg>
)

const Girar = () => (
  <Svg dx={-3} dy={-2}>
    <path d="M80 63 A32 32 0 1 1 78 36" fill="none" strokeWidth={20} />
    <path d="M80 63 A32 32 0 1 1 78 36" fill="none" stroke={LARANJA} strokeWidth={8} />
    <path d="M88 22 L62 38 L86 50 Z" fill={LARANJA} />
  </Svg>
)

const Escalar = () => (
  <Svg>
    <rect x="10" y="10" width="80" height="80" rx="10" fill="none" strokeWidth={5} strokeDasharray="10 9" />
    <rect x="10" y="50" width="40" height="40" rx="8" fill={ROXO} />
    <path d="M44 56 L82 18 M62 18 H82 V38" fill="none" />
  </Svg>
)

const Desenhar = () => (
  <Svg dx={-2} dy={2}>
    <g transform="rotate(45 50 50)">
      <rect x="39" y="2" width="22" height="16" rx="5" fill="#f38ba0" />
      <rect x="39" y="18" width="22" height="50" fill={AMARELO} />
      <path d="M39 68 H61 L50 92 Z" fill="#f7d9b5" />
      <path d="M45.5 82 H54.5 L50 92 Z" fill={TINTA} strokeWidth={4} />
    </g>
  </Svg>
)

// ---------- Barra ----------

const Desfazer = () => (
  <Svg dx={-4} dy={-4}>
    <path d="M28 42 H62 A22 22 0 0 1 62 86 H40" fill="none" strokeWidth={10} />
    <path d="M44 22 L24 42 L44 62" fill="none" strokeWidth={10} />
  </Svg>
)

const Refazer = () => (
  <Svg dx={4} dy={-4}>
    <g transform="translate(100 0) scale(-1 1)">
      <path d="M28 42 H62 A22 22 0 0 1 62 86 H40" fill="none" strokeWidth={10} />
      <path d="M44 22 L24 42 L44 62" fill="none" strokeWidth={10} />
    </g>
  </Svg>
)

const Grade = () => (
  <Svg>
    <rect x="10" y="10" width="80" height="80" rx="12" fill="#a6e3bd" />
    <path d="M37 10 V90 M63 10 V90 M10 37 H90 M10 63 H90" fill="none" strokeWidth={5} />
  </Svg>
)

const Olho = () => (
  <Svg>
    <path d="M6 50 Q50 4 94 50 Q50 96 6 50 Z" fill="#fff" />
    <circle cx="50" cy="50" r="17" fill={AZUL} />
    <circle cx="50" cy="50" r="6" fill={TINTA} stroke="none" />
  </Svg>
)

const Novo = () => (
  <Svg dx={-5}>
    <path d="M18 8 H56 L76 28 V92 H18 Z" fill="#fff" />
    <path d="M56 8 V28 H76" fill="none" />
    <circle cx="72" cy="74" r="20" fill={VERDE} />
    <path d="M72 64 V84 M62 74 H82" stroke="#fff" />
  </Svg>
)

const Abrir = () => (
  <Svg dy={-4}>
    <path d="M8 26 Q8 18 16 18 H38 L46 28 H84 Q92 28 92 36 V82 Q92 90 84 90 H16 Q8 90 8 82 Z" fill="#e8a52a" />
    <path d="M8 46 Q8 42 12 42 H88 Q92 42 92 46 V82 Q92 90 84 90 H16 Q8 90 8 82 Z" fill={AMARELO} />
  </Svg>
)

// Seta para baixo + bandeja: crianças de hoje nunca viram um disquete.
const Salvar = () => (
  <Svg>
    <path d="M10 62 V80 Q10 90 20 90 H80 Q90 90 90 80 V62" fill="none" strokeWidth={9} />
    <path d="M40 8 H60 V40 H76 L50 70 L24 40 H40 Z" fill={AZUL} />
  </Svg>
)

const Buscar = () => (
  <Svg>
    <path d="M64 64 L88 88" strokeWidth={16} />
    <circle cx="42" cy="42" r="28" fill="#e3f2ff" />
    <path d="M28 36 Q30 26 40 24" fill="none" stroke="#fff" strokeWidth={6} />
  </Svg>
)

const Aviso = () => (
  <Svg>
    <path d="M50 8 L94 88 H6 Z" fill={AMARELO} />
    <path d="M50 38 V60" fill="none" strokeWidth={9} />
    <circle cx="50" cy="74" r="1" strokeWidth={10} />
  </Svg>
)

// ---------- Propriedades ----------

const Cadeado = () => (
  <Svg>
    <path d="M32 46 V34 A18 18 0 0 1 68 34 V46" fill="none" strokeWidth={10} />
    <rect x="18" y="44" width="64" height="48" rx="12" fill={AMARELO} />
    <path d="M50 62 V74" fill="none" strokeWidth={9} />
  </Svg>
)

const Regua = () => (
  <Svg>
    <rect x="6" y="32" width="88" height="36" rx="6" fill={AMARELO} />
    <path d="M22 32 V48 M36 32 V42 M50 32 V48 M64 32 V42 M78 32 V48" fill="none" strokeWidth={5} />
  </Svg>
)

const Grudar = () => (
  <Svg>
    <rect x="10" y="34" width="50" height="32" rx="16" fill="none" strokeWidth={9} />
    <rect x="40" y="34" width="50" height="32" rx="16" fill="none" strokeWidth={9} />
  </Svg>
)

const Soltar = () => (
  <Svg>
    <rect x="4" y="34" width="36" height="32" rx="16" fill="none" strokeWidth={9} />
    <rect x="60" y="34" width="36" height="32" rx="16" fill="none" strokeWidth={9} />
    <path d="M50 14 V28 M50 72 V86" fill="none" strokeWidth={6} />
  </Svg>
)

const Duplicar = () => (
  <Svg>
    <rect x="8" y="8" width="56" height="56" rx="12" fill="#a6d4ff" />
    <rect x="36" y="36" width="56" height="56" rx="12" fill={AZUL} />
    <path d="M64 52 V76 M52 64 H76" stroke="#fff" />
  </Svg>
)

const Lixeira = () => (
  <Svg>
    <path d="M38 22 V12 H62 V22" fill="none" />
    <path d="M22 26 L28 90 H72 L78 26 Z" fill="#fff" />
    <path d="M12 24 H88" fill="none" strokeWidth={9} />
    <path d="M42 42 V74 M58 42 V74" fill="none" strokeWidth={6} />
  </Svg>
)

// ---------- Parts (miniaturas da caixa de ferramentas) ----------

const Bloco = () => (
  <Svg>
    <path d="M50 10 L88 29 L50 48 L12 29 Z" fill="#ffa56b" />
    <path d="M12 29 L50 48 V92 L12 73 Z" fill={LARANJA} />
    <path d="M50 48 L88 29 V73 L50 92 Z" fill="#c4500c" />
  </Svg>
)

const Esfera = () => (
  <Svg>
    <circle cx="50" cy="50" r="40" fill={AZUL} />
    <path d="M30 80 A40 40 0 0 0 90 50 A34 34 0 0 1 30 80 Z" fill="#1f7fd6" stroke="none" />
    <path d="M26 40 Q30 26 44 22" fill="none" stroke="#fff" strokeWidth={7} strokeOpacity={0.75} />
  </Svg>
)

const Cilindro = () => (
  <Svg>
    <path d="M16 24 V76 A34 14 0 0 0 84 76 V24" fill={VERDE} />
    <ellipse cx="50" cy="24" rx="34" ry="14" fill="#7fd1a2" />
  </Svg>
)

const Cunha = () => (
  <Svg>
    <path d="M10 34 L44 16 L90 72 L56 90 Z" fill="#ffe08a" />
    <path d="M10 34 V90 H56 Z" fill={AMARELO} />
    <path d="M56 90 L90 72" fill="none" />
  </Svg>
)

const Desenho = () => (
  <Svg>
    <path d="M14 70 L30 22 L62 30 L86 58 L60 88 Z" fill="#d4b8f0" />
    <circle cx="30" cy="22" r="5" fill={TINTA} />
    <circle cx="62" cy="30" r="5" fill={TINTA} />
    <circle cx="86" cy="58" r="5" fill={TINTA} />
    <circle cx="60" cy="88" r="5" fill={TINTA} />
    <circle cx="14" cy="70" r="5" fill={TINTA} />
  </Svg>
)

const Pecas = () => (
  <Svg>
    <rect x="6" y="54" width="42" height="36" rx="7" fill={VERMELHO} />
    <rect x="52" y="54" width="42" height="36" rx="7" fill={AZUL} />
    <rect x="29" y="14" width="42" height="36" rx="7" fill={AMARELO} />
  </Svg>
)

// ---------- Categorias do catálogo ----------

const Natureza = () => (
  <Svg>
    <rect x="42" y="58" width="16" height="34" rx="4" fill="#a0643c" />
    <circle cx="50" cy="40" r="32" fill={VERDE} />
    <path d="M32 34 Q34 22 46 18" fill="none" stroke="#fff" strokeWidth={6} strokeOpacity={0.5} />
  </Svg>
)

const Casas = () => (
  <Svg>
    <rect x="18" y="44" width="64" height="46" fill="#fff" />
    <path d="M8 50 L50 12 L92 50 Z" fill={VERMELHO} />
    <rect x="42" y="62" width="16" height="28" fill={AZUL} />
  </Svg>
)

const Veiculos = () => (
  <Svg>
    <path d="M8 62 V54 Q8 46 16 46 H24 L34 28 H66 L78 46 H84 Q92 46 92 54 V62 Q92 72 84 72 H16 Q8 72 8 62 Z" fill={AZUL} />
    <path d="M38 36 H62 L68 46 H32 Z" fill="#e3f2ff" strokeWidth={5} />
    <circle cx="28" cy="72" r="11" fill="#6b6e85" />
    <circle cx="72" cy="72" r="11" fill="#6b6e85" />
  </Svg>
)

const Seres = () => (
  <Svg>
    <ellipse cx="50" cy="66" rx="24" ry="20" fill={LARANJA} />
    <circle cx="20" cy="42" r="10" fill={LARANJA} />
    <circle cx="38" cy="22" r="10" fill={LARANJA} />
    <circle cx="62" cy="22" r="10" fill={LARANJA} />
    <circle cx="80" cy="42" r="10" fill={LARANJA} />
  </Svg>
)

const Objetos = () => (
  <Svg>
    <path d="M50 10 L88 29 L50 48 L12 29 Z" fill="#ecc596" />
    <path d="M12 29 L50 48 V92 L12 73 Z" fill="#d9a066" />
    <path d="M50 48 L88 29 V73 L50 92 Z" fill="#b57b40" />
    <path d="M31 19.5 L69 38.5" fill="none" stroke="#fff" strokeWidth={6} />
  </Svg>
)

const Pessoas = () => (
  <Svg>
    <circle cx="50" cy="28" r="17" fill={AMARELO} />
    <path d="M20 90 V72 Q20 52 40 52 H60 Q80 52 80 72 V90 Z" fill={AZUL} />
  </Svg>
)

// Modos do ✏️ Desenhar.
const Linhas = () => (
  <Svg>
    <path d="M14 78 L34 26 L62 62 L86 20" fill="none" strokeWidth={8} />
    <circle cx="14" cy="78" r="8" fill={VERDE} strokeWidth={5} />
    <circle cx="86" cy="20" r="8" fill="#fff" strokeWidth={5} />
  </Svg>
)

const Retangulo = () => (
  <Svg>
    <rect x="10" y="24" width="80" height="52" rx="4" fill={AZUL} />
  </Svg>
)

const Circulo = () => (
  <Svg>
    <circle cx="50" cy="50" r="40" fill={LARANJA} />
  </Svg>
)

const Poligono = () => (
  <Svg>
    <path d="M50 8 L88 30 L88 70 L50 92 L12 70 L12 30 Z" fill={ROXO} />
  </Svg>
)

// Casinha: "volta a câmera para o começo".
const Inicio = () => (
  <Svg>
    <path d="M14 48 L50 16 L86 48" fill="none" />
    <path d="M24 42 V84 H76 V42 L50 20 Z" fill={AZUL} />
    <path d="M42 84 V62 H58 V84" fill={AMARELO} />
  </Svg>
)

export const Icon = {
  Selecionar, Mover, Girar, Escalar, Desenhar,
  Desfazer, Refazer, Grade, Olho, Novo, Abrir, Salvar, Buscar, Aviso,
  Cadeado, Regua, Grudar, Soltar, Duplicar, Lixeira, Pecas, Inicio, Linhas, Retangulo, Circulo, Poligono,
}

export const SHAPE_ICONS = { block: Bloco, sphere: Esfera, cylinder: Cilindro, wedge: Cunha, sketch: Desenho }

/** Por id de categoria do catalog.json; categoria nova sem desenho cai no emoji do índice. */
export const CATEGORY_ICONS: Record<string, () => ReactNode> = {
  natureza: Natureza, construcoes: Casas, animais: Seres, pessoas: Pessoas, veiculos: Veiculos, objetos: Objetos,
}
