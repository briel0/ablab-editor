import { Analytics } from '@vercel/analytics/react'
import { Viewport } from './scene/Viewport'
import { FileMenu, Properties, Toast, Toolbar, Toolbox } from './ui/Panels'
import { useShortcuts } from './shortcuts'

export default function App() {
  useShortcuts()
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">🧪 AbLab3D</span>
        <Toolbar />
        <FileMenu />
      </header>
      <Toolbox />
      <main className="viewport">
        <Viewport />
        <Toast />
      </main>
      <Properties />
      <Analytics />
    </div>
  )
}
