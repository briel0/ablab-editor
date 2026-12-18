import '@fontsource/fredoka/latin-500.css'
import '@fontsource/fredoka/latin-700.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startAutosave } from './persistence'
import { useStore } from './store'
import { loadLang } from './i18n'

// English loads first (only for those who chose it), so every text is
// already translated when the app starts. If it fails to download (school
// Wi-Fi), the app opens in Portuguese.
void loadLang()
  .catch(() => {})
  .then(() => {
    // Dev only: `/?estresse` loads the stress world (CLAUDE.md, performance
    // budget) instead of the saved one, and saves nothing over it.
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('estresse')) {
      void import('./dev/stress').then(({ stressWorld, stressScripts }) => {
        const s = useStore.getState()
        const world = stressWorld()
        s.loadWorld(world, stressScripts(world.order))
        s.setSaveNotice({ kind: 'off', text: 'Mundo de estresse (só para medir): nada é salvo.' })
      })
    } else {
      void startAutosave()
    }

    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
