import { useEffect } from 'react'
import { useStore } from './store'
import type { Tool } from './store'
import { copySelected, cutSelected, deleteSelected, duplicateSelected, paste, redo, toggleAlign, toggleGlue, undo } from './actions'

const TOOL_KEYS: Record<string, Tool> = { '1': 'select', '2': 'move', '3': 'rotate', '4': 'scale', '5': 'sketch' }

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const s = useStore.getState()
      const k = e.key.toLowerCase()
      const ctrl = e.ctrlKey || e.metaKey
      // Blocks running in Construir: the world is locked and the keys are theirs.
      if (s.running && s.mode === 'build') return
      if (s.mode === 'paint') {
        // Pintar: undo/redo of the paint; Esc goes back to choosing an object.
        if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
        else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo() }
        else if (k === 'escape') s.select(null)
        return
      }
      if (s.mode === 'code') {
        // Programar: only undo/redo (of the blocks) and Esc. Delete, Ctrl+D
        // and the tool keys would change the world by surprise.
        if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
        else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo() }
        else if (k === 'escape') {
          if (s.picking) s.setPicking(null)
        }
        return
      }
      if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
      else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo() }
      else if (ctrl && k === 'd') { e.preventDefault(); duplicateSelected() }
      else if (ctrl && k === 'c') { e.preventDefault(); copySelected() }
      else if (ctrl && k === 'x') { e.preventDefault(); cutSelected() }
      else if (ctrl && k === 'v') { e.preventDefault(); paste() }
      else if (k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSelected() }
      else if (!ctrl && TOOL_KEYS[k]) s.setTool(TOOL_KEYS[k])
      else if (!ctrl && k === 'l') toggleAlign()
      else if (!ctrl && k === 'g') toggleGlue()
      // preventDefault: Enter on the focused Grudar button would start it again.
      else if (k === 'enter' && s.gluing) { e.preventDefault(); s.setGluing(false) }
      else if (k === 'escape') {
        if (s.gluing) s.setGluing(false)
        else if (s.align) s.setAlign(null)
        else s.select(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
