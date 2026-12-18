import { lazy, Suspense } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { Viewport } from './scene/Viewport'
import { FileMenu, HomeViewButton, ModeSwitch, Properties, Toast, Toolbar, Toolbox, ViewBar } from './ui/Panels'
import { useShortcuts } from './shortcuts'
import { useStore } from './store'
import logo from './ui/logo.svg'

// The block editor (Programar tab) loads only the first time it is opened.
const CodeEditor = lazy(() => import('./blocks/editor/CodeEditor'))
const Stage = lazy(() => import('./blocks/editor/Stage'))
const ActorList = lazy(() => import('./blocks/editor/ActorList'))
// The painting workshop (Pintar tab) also loads only when first opened.
const PaintTab = lazy(() => import('./paint/PaintTab'))

export default function App() {
  useShortcuts()
  const code = useStore((s) => s.mode === 'code')
  const paint = useStore((s) => s.mode === 'paint')
  const picking = useStore((s) => !!s.picking)
  const running = useStore((s) => s.running)
  return (
    // The viewport stays the same element in both tabs (only the grid moves
    // it), so the 3D canvas is never rebuilt when switching.
    <div className={'app' + (code ? ' code' : '') + (paint ? ' paint' : '') + (picking ? ' picking' : '') + (running ? ' running' : '')}>
      <header className="topbar">
        <span className="brand">
          <img src={logo} alt="" width={36} height={36} />
          <span className="brand-name">AbLab<sup>3D</sup></span>
        </span>
        <ModeSwitch />
        <Toolbar />
        <FileMenu />
      </header>
      {!code && !paint && <Toolbox />}
      {paint && (
        <Suspense fallback={null}>
          <PaintTab />
        </Suspense>
      )}
      {code && (
        <Suspense fallback={<div className="code-loading" />}>
          <CodeEditor />
        </Suspense>
      )}
      <main className="viewport">
        <Viewport />
        <Suspense fallback={null}>
          <Stage />
        </Suspense>
        {!code && !paint && <HomeViewButton />}
        {!code && !paint && <ViewBar />}
        <Toast />
      </main>
      {!code && !paint && <Properties />}
      {code && (
        <Suspense fallback={null}>
          <ActorList />
        </Suspense>
      )}
      <Analytics />
    </div>
  )
}
