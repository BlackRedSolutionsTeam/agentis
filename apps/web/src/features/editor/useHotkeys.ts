import { useEffect, useRef } from 'react'
import type { CanvasCommands } from '@/features/canvas'
import { useWorkspaceStore } from '@/features/workspace'
import { hasOpenLayer } from '@/shared/ui/layerStore'
import { useUiSignals } from '@/shared/ui/uiSignals'
import { useAppStore } from './appStore'

interface HotkeyHandlers {
  commands: CanvasCommands
  flush: () => Promise<void>
  back: () => void
  readOnly?: boolean
}

const READ_ONLY_PLAIN = new Set(['delete', 'backspace', 'a', 's', 'c', 'l'])
const READ_ONLY_MODIFIED = new Set(['z', 'd'])

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export function isFlowElement(target: EventTarget | null): boolean {
  return (
    target instanceof Element && target.closest('.react-flow__node, .react-flow__edge') !== null
  )
}

function singleSelectedId(): string | null {
  const { nodeIds, linkIds } = useWorkspaceStore.getState().selection
  return nodeIds.length === 1 && linkIds.length === 0 ? (nodeIds[0] ?? null) : null
}

function escape(back: (() => void) | null): void {
  const app = useAppStore.getState()
  const selected = singleSelectedId()
  if (selected !== null && app.dismissedInspectorFor !== selected) {
    app.dismissInspector(selected)
    return
  }
  const { nodeIds, linkIds } = useWorkspaceStore.getState().selection
  if (nodeIds.length === 0 && linkIds.length === 0) {
    back?.()
    return
  }
  useWorkspaceStore.getState().clearSelection()
}

function withModifier(event: KeyboardEvent, handlers: HotkeyHandlers, editable: boolean): void {
  const { commands } = handlers
  const store = useWorkspaceStore.getState()
  const key = event.key.toLowerCase()
  const run = (action: () => void): void => {
    event.preventDefault()
    action()
  }
  switch (key) {
    case 's':
      run(() => {
        if (!event.shiftKey) void handlers.flush()
      })
      return
    case '/':
      run(() => {
        useAppStore.getState().setShortcutsOpen(true)
      })
      return
    case '\\': {
      const selected = singleSelectedId()
      if (selected === null) return
      const app = useAppStore.getState()
      run(() => {
        if (app.dismissedInspectorFor === selected) app.restoreInspector()
        else app.dismissInspector(selected)
      })
      return
    }
    case '0':
      run(commands.fit)
      return
    case '=':
    case '+':
      run(commands.zoomIn)
      return
    case '-':
      run(commands.zoomOut)
      return
    default:
  }
  if (editable) return
  if (handlers.readOnly === true && READ_ONLY_MODIFIED.has(key)) return
  switch (key) {
    case 'z':
      run(event.shiftKey ? store.redo : store.undo)
      return
    case 'd':
      run(commands.duplicateSelection)
      return
    case 'a':
      run(commands.selectAll)
      return
    default:
  }
}

function plainKey(event: KeyboardEvent, handlers: HotkeyHandlers): void {
  const { commands } = handlers
  if (handlers.readOnly === true && READ_ONLY_PLAIN.has(event.key.toLowerCase())) return
  const run = (action: () => void): void => {
    event.preventDefault()
    action()
  }
  switch (event.key) {
    case 'Delete':
    case 'Backspace':
      run(() => {
        const selected = singleSelectedId()
        commands.deleteSelection(() => {
          if (selected !== null) useAppStore.getState().dismissInspector(selected)
        })
      })
      return
    case '?':
      run(() => {
        useAppStore.getState().setShortcutsOpen(true)
      })
      return
    default:
  }
  if (event.shiftKey) return
  switch (event.key.toLowerCase()) {
    case 'a':
      run(() => {
        commands.addNode('agent')
      })
      return
    case 's':
      run(() => {
        commands.addNode('skill')
      })
      return
    case 'c': {
      const selected = singleSelectedId()
      if (selected === null) return
      const isAgent = useWorkspaceStore
        .getState()
        .workspace?.agents.some((agent) => agent.id === selected)
      if (isAgent !== true) return
      run(() => {
        useAppStore.getState().restoreInspector()
        useUiSignals.getState().requestLinkPicker(selected)
      })
      return
    }
    case 'l':
      run(commands.organize)
      return
    case 'f':
      run(commands.fit)
      return
    default:
  }
}

export function useHotkeys(handlers: HotkeyHandlers): void {
  const ref = useRef(handlers)
  useEffect(() => {
    ref.current = handlers
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.isComposing) return
      if (event.altKey) {
        if (event.key === 'ArrowLeft' && !isEditable(event.target) && !hasOpenLayer()) {
          event.preventDefault()
          ref.current.back()
        }
        return
      }
      const app = useAppStore.getState()
      const blocked = hasOpenLayer() || app.shortcutsOpen
      const editable = isEditable(event.target)
      if (event.key === 'Escape') {
        if (!blocked) escape(editable || isFlowElement(event.target) ? null : ref.current.back)
        return
      }
      if (blocked) return
      if (event.metaKey || event.ctrlKey) {
        withModifier(event, ref.current, editable)
        return
      }
      if (editable) return
      plainKey(event, ref.current)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])
}
