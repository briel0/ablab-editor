import { Analytics } from '@vercel/analytics/react'
import { Viewport } from './scene/Viewport'
import { FileMenu, HomeViewButton, WorldTitle, Properties, Toast, Toolbar, Toolbox, ViewBar } from './ui/Panels'
import { useShortcuts } from './shortcuts'
import logo from './ui/logo.svg'

export default function App() {
  useShortcuts()
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand">
            <img src={logo} alt="" width={36} height={36} />
            <span className="brand-name">AbLab<sup>3D</sup></span>
          </span>
          <WorldTitle />
        </div>
        <Toolbar />
        <FileMenu />
      </header>
      <Toolbox />
      <main className="viewport">
        <Viewport />
        <HomeViewButton />
        <ViewBar />
        <Toast />
      </main>
      <Properties />
      <Analytics />
    </div>
  )
}
