// Interface em português ou inglês (idioma do navegador, ou o escolhido no
// 🌐). Sem biblioteca: a chave é a própria frase em português e `EN` traz
// a tradução. O tipo de `t()` só aceita
// frases que estão em `EN`, então esquecer uma tradução é erro de compilação.
// Trocar de idioma recarrega a página (o mundo é salvo antes): assim o idioma
// é fixo durante a sessão e nenhum componente precisa reagir a ele.

export type Lang = 'pt' | 'en'

const KEY = 'ablab3d:idioma'

function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'pt' || saved === 'en') return saved
  } catch {
    /* sem armazenamento: usa o idioma do navegador */
  }
  // Navegador em português abre em português; qualquer outro, em inglês.
  return navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en'
}

export const LANG: Lang = detect()
export const LOCALE = LANG === 'en' ? 'en-US' : 'pt-BR'
document.documentElement.lang = LOCALE

// O inglês vem num arquivo à parte (3 KB), baixado só quando o idioma é
// inglês: quem escolhe português não baixa nada. main.tsx espera
// `loadLang()` antes de abrir o app; textos fora de componentes são getters,
// lidos só depois disso.
let EN: typeof import('./i18n.en').EN | null = null
export async function loadLang() {
  if (LANG === 'en') EN = (await import('./i18n.en')).EN
}

export type Phrase = keyof typeof import('./i18n.en').EN

/** Frase no idioma atual; `{nome}` é trocado por `vars.nome`. */
export function t(pt: Phrase, vars?: Record<string, string | number>): string {
  let s: string = EN ? EN[pt] : pt
  if (vars) for (const k in vars) s = s.replaceAll(`{${k}}`, String(vars[k]))
  return s
}

/** Nome de um modelo ou aba do catálogo (`en` vem de catalog/selection.json). */
export const tName = (o: { name: string; en?: string }) => (LANG === 'en' && o.en) || o.name

export function setLang(lang: Lang, beforeReload: () => Promise<void>) {
  if (lang === LANG) return
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    /* sem armazenamento: não dá pra lembrar o idioma */
    return
  }
  void beforeReload().finally(() => location.reload())
}
