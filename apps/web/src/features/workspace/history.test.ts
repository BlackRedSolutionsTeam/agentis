import { describe, expect, it } from 'vitest'
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
} from './history'

describe('history', () => {
  it('empilha, desfaz e refaz', () => {
    let history = createHistory(0)
    history = pushHistory(history, 1, { at: 0 })
    history = pushHistory(history, 2, { at: 10 })
    expect(history.present).toBe(2)
    history = undoHistory(history)
    expect(history.present).toBe(1)
    expect(canRedo(history)).toBe(true)
    history = redoHistory(history)
    expect(history.present).toBe(2)
    expect(canRedo(history)).toBe(false)
  })

  it('não desfaz além do começo nem refaz além do fim', () => {
    const history = createHistory('a')
    expect(canUndo(history)).toBe(false)
    expect(undoHistory(history)).toBe(history)
    expect(redoHistory(history)).toBe(history)
  })

  it('uma edição nova apaga o que seria refeito', () => {
    let history = pushHistory(createHistory(0), 1, { at: 0 })
    history = undoHistory(history)
    history = pushHistory(history, 5, { at: 10 })
    expect(history.future).toEqual([])
    expect(history.past).toEqual([0])
  })

  it('guarda no máximo 100 passos', () => {
    let history = createHistory(0)
    for (let step = 1; step <= 150; step += 1) history = pushHistory(history, step, { at: step })
    expect(history.past).toHaveLength(100)
    expect(history.past[0]).toBe(50)
    for (let step = 0; step < 100; step += 1) history = undoHistory(history)
    expect(history.present).toBe(50)
    expect(canUndo(history)).toBe(false)
  })

  it('agrupa a digitação do mesmo campo dentro de 1 segundo', () => {
    let history = createHistory('')
    history = pushHistory(history, 'a', { at: 0, group: 'agent:1:name' })
    history = pushHistory(history, 'ab', { at: 400, group: 'agent:1:name' })
    history = pushHistory(history, 'abc', { at: 900, group: 'agent:1:name' })
    expect(history.past).toEqual([''])
    expect(history.present).toBe('abc')
  })

  it('não agrupa campos diferentes nem edições espaçadas', () => {
    let history = createHistory('')
    history = pushHistory(history, 'a', { at: 0, group: 'x' })
    history = pushHistory(history, 'ab', { at: 100, group: 'y' })
    history = pushHistory(history, 'abc', { at: 2000, group: 'y' })
    expect(history.past).toEqual(['', 'a', 'ab'])
  })

  it('edição sem grupo nunca agrupa', () => {
    let history = createHistory(0)
    history = pushHistory(history, 1, { at: 0 })
    history = pushHistory(history, 2, { at: 1 })
    expect(history.past).toEqual([0, 1])
  })

  it('desfazer encerra o grupo atual', () => {
    let history = pushHistory(createHistory(0), 1, { at: 0, group: 'g' })
    history = undoHistory(history)
    history = redoHistory(history)
    history = pushHistory(history, 2, { at: 10, group: 'g' })
    expect(history.past).toEqual([0, 1])
  })

  it('replacePresent troca o presente sem criar passo', () => {
    const history = replacePresent(pushHistory(createHistory(0), 1, { at: 0 }), 9)
    expect(history.present).toBe(9)
    expect(history.past).toEqual([0])
  })
})
