// Limites e padrões globais. Ver CLAUDE.md: desempenho é prioridade máxima.
export const MAX_OBJECTS = 300
export const DPR: [number, number] = [1, 1.5]
export const DEFAULT_GRID_STEP = 1
export const DEFAULT_ROTATE_STEP_DEG = 15
export const BASEPLATE_SIZE = 128

// Programação em blocos (ver CLAUDE.md, "Programação em blocos"). Chutes
// iniciais de 18/12/2026, para o Celeron N4020: ajustar medindo.
/** Blocos por ator: limita o editor (SVG engasga com centenas de blocos). */
export const BLOCKS_PER_ACTOR_MAX = 150
/** Scripts rodando ao mesmo tempo (protege de "transmitir" dentro de "sempre"). */
export const MAX_THREADS = 100
/** Passos de execução por segundo, fixos como no Scratch. */
export const TICKS_PER_SECOND = 30
/** Tempo máximo de scripts por passo; o resto fica para desenhar a tela. */
export const TICK_WORK_MS = 8
/** Pinturas diferentes por mundo (cada uma ~1,4 MB de vídeo); cópias não contam. */
export const MAX_PAINTS = 50
/** Variáveis por mundo (cada uma pode ter uma etiqueta na tela). */
export const MAX_VARIABLES = 20
/** Passos de desfazer guardados por ator na aba Programar. */
export const BLOCK_HISTORY_LIMIT = 50
