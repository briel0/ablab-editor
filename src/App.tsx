import { Analytics } from '@vercel/analytics/react'
import { Viewport } from './scene/Viewport'

export default function App() {
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">🧪 AbLab</span>
      </header>
      <main className="viewport">
        <Viewport />
      </main>
      <Analytics />
    </div>
  )
}
