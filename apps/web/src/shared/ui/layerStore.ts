import { useEffect, useRef } from 'react'
import { create } from 'zustand'

interface Layer {
  id: number
  onEscape: () => void
}

interface LayerState {
  stack: Layer[]
}

export const useLayerStore = create<LayerState>(() => ({ stack: [] }))

let nextLayerId = 1

export function useLayer(open: boolean, onEscape: () => void): void {
  const handler = useRef(onEscape)
  useEffect(() => {
    handler.current = onEscape
  })
  useEffect(() => {
    if (!open) return undefined
    const id = nextLayerId
    nextLayerId += 1
    useLayerStore.setState((state) => ({
      stack: [...state.stack, { id, onEscape: () => handler.current() }],
    }))
    return () => {
      useLayerStore.setState((state) => ({ stack: state.stack.filter((layer) => layer.id !== id) }))
    }
  }, [open])
}

export function useLayerEscape(): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const top = useLayerStore.getState().stack.at(-1)
      if (top === undefined) return
      event.preventDefault()
      top.onEscape()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])
}

export function hasOpenLayer(): boolean {
  return useLayerStore.getState().stack.length > 0
}
